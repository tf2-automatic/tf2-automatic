import { RedisService } from '@liaoliaots/nestjs-redis';
import {
  Listing,
  ListingError,
  Token,
  ListingLimits,
} from '@tf2-automatic/bptf-manager-data';
import { ListingDto } from '@tf2-automatic/dto';
import { Redis } from 'ioredis';
import {
  BatchCreateListingResponse,
  BatchDeleteListingResponse,
  BatchUpdateListingResponse,
  DeleteAllListingsResponse,
  GetListingsResponse,
  UpdateListingBody,
} from './interfaces/bptf.interface';
import { firstValueFrom } from 'rxjs';
import { HttpService } from '@nestjs/axios';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import SteamID from 'steamid';
import {
  CurrentListingsCreateFailedEvent,
  CurrentListingsCreatedEvent,
  CurrentListingsDeletedEvent,
} from './interfaces/events.interface';
import { Logger, OnModuleDestroy } from '@nestjs/common';
import { ListingLimitsService } from './listing-limits.service';
import { FlowProducer, Job, Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import {
  JobData,
  JobName,
  JobType,
} from './interfaces/get-listings.queue.interface';
import { DesiredListing } from './classes/desired-listing.class';
import { pack, unpack } from 'msgpackr';
import assert from 'assert';

// A failed page fails its done job, which would otherwise wait for it forever
const FETCH_JOB_OPTIONS = { failParentOnFailure: true };

// Keeps temp keys non-empty, Redis can't store an empty hash
const TEMP_PLACEHOLDER = 'placeholder';

// Seconds before temp keys expire
const TEMP_TTL = 5 * 60;

// Overwrites only fields that exist, returns the written ones
const UPDATE_EXISTING_SCRIPT = `
local written = {}
for i = 1, #ARGV, 2 do
  if redis.call('HEXISTS', KEYS[1], ARGV[i]) == 1 then
    redis.call('HSET', KEYS[1], ARGV[i], ARGV[i + 1])
    written[#written + 1] = ARGV[i]
  end
end
return written
`;

export class CurrentListingsService implements OnModuleDestroy {
  private readonly logger = new Logger(CurrentListingsService.name);

  private readonly producer: FlowProducer = new FlowProducer(this.queue.opts);

  private readonly redis: Redis = this.redisService.getOrThrow();

  constructor(
    private readonly redisService: RedisService,
    private readonly httpService: HttpService,
    private readonly eventEmitter: EventEmitter2,
    private readonly listingLimitsService: ListingLimitsService,
    @InjectQueue('get-listings')
    private readonly queue: Queue<JobData, unknown, JobName>,
  ) {}

  @OnEvent('agents.registered')
  private async agentsRegistered(steamid: SteamID): Promise<void> {
    return this.refreshListings(steamid);
  }

  async refreshListings(steamid: SteamID): Promise<void> {
    const time = Date.now();

    const tempKey = this.getTempCurrentKey(steamid, time);
    const tempKeysKey = this.getTempKeysKey(steamid);

    // Track the temp key before fetching so writes made before the first page are kept
    await this.redis
      .multi()
      .hmset(tempKey, { [TEMP_PLACEHOLDER]: '' })
      .expire(tempKey, TEMP_TTL)
      .sadd(tempKeysKey, tempKey)
      .expire(tempKeysKey, TEMP_TTL)
      .exec();

    await this.producer.add(
      {
        name: JobType.Done,
        queueName: this.queue.name,
        data: {
          steamid64: steamid.getSteamID64(),
          start: time,
        },
        children: [
          {
            name: JobType.Active,
            queueName: this.queue.name,
            data: {
              steamid64: steamid.getSteamID64(),
              start: time,
            },
            opts: FETCH_JOB_OPTIONS,
          },
          {
            name: JobType.Archived,
            queueName: this.queue.name,
            data: {
              steamid64: steamid.getSteamID64(),
              start: time,
            },
            opts: FETCH_JOB_OPTIONS,
          },
        ],
      },
      {
        queuesOptions: {
          [this.queue.name]: {
            defaultJobOptions: this.queue.defaultJobOptions,
          },
        },
      },
    );
  }

  private async createJob(
    job: Job<JobData, unknown, JobType>,
    skip?: number,
    limit?: number,
    delay?: number,
  ): Promise<void> {
    assert(job.parent, 'Job has no parent');
    assert(job.parent.id, 'Parent has no id');

    await this.queue.add(
      job.name,
      {
        steamid64: job.data.steamid64,
        start: job.data.start,
        skip,
        limit,
      },
      {
        ...FETCH_JOB_OPTIONS,
        jobId:
          job.data.steamid64 +
          '_' +
          job.name +
          '_' +
          job.data.start +
          '_' +
          skip +
          '_' +
          limit,
        delay,
        parent: {
          id: job.parent.id,
          queue: job.queueQualifiedName,
        },
      },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.producer.close();
  }

  async getAllCurrent(steamid: SteamID): Promise<Listing[]> {
    const values = await this.redis.hvalsBuffer(this.getCurrentKey(steamid));

    return values.map((raw) => {
      return unpack(raw) as Listing;
    });
  }

  async getListingsByIds(
    steamid: SteamID,
    ids: string[],
  ): Promise<Map<string, Listing>> {
    const result = new Map<string, Listing>();

    if (ids.length === 0) {
      return result;
    }

    const values = await this.redis.hmgetBuffer(
      this.getCurrentKey(steamid),
      ...ids,
    );

    values.forEach((raw) => {
      if (raw === null) {
        return;
      }

      const listing = unpack(raw) as Listing;

      result.set(listing.id, listing);
    });

    return result;
  }

  async deleteListings(token: Token, ids: string[]) {
    const steamid = new SteamID(token.steamid64);

    // Figure out what listings should be deleted from the database
    const exists = await this.redis.smismember(
      this.getCurrentShouldNotDeleteEntryKey(steamid),
      ...ids,
    );

    const limits = await this.listingLimitsService.getLimits(steamid);

    const start = Date.now();
    const result = await this._deleteListings(token, ids);

    this.logger[result.deleted > 0 ? 'log' : 'debug'](
      `Deleted ${result.deleted} active listing(s) in ${Date.now() - start}ms`,
    );

    // Filter out listings that should not be deleted (for example, when deleting active listing because newest was archived)
    const remove =
      exists.length === 0 ? ids : ids.filter((id, index) => !exists[index]);

    await this.deleteTempListings(steamid, remove);

    // Delete current listings in database
    const transaction = this.redis.multi();

    if (remove.length > 0) {
      // Remove listings from database
      transaction.hdel(this.getCurrentKey(steamid), ...remove);
    }

    // Remove flag that listings should not be deleted
    transaction.srem(this.getCurrentShouldNotDeleteEntryKey(steamid), ...ids);

    if (result.deleted > 0) {
      // Remove old listings from old limits
      this.listingLimitsService.chainableSaveLimits(transaction, steamid, {
        used: Math.max(limits.used - result.deleted, 0),
      });
    }

    await transaction.exec();

    // Publish that the listings have been deleted
    this.eventEmitter.emit('current-listings.deleted', {
      steamid,
      ids,
      isActive: true,
    } satisfies CurrentListingsDeletedEvent);

    return result;
  }

  async deleteArchivedListings(token: Token, ids: string[]) {
    const steamid = new SteamID(token.steamid64);

    const start = Date.now();
    const result = await this._deleteArchivedListings(token, ids);

    this.logger[result.deleted > 0 ? 'log' : 'debug'](
      `Deleted ${result.deleted} archived listing(s) in ${Date.now() - start}ms`,
    );

    await this.deleteTempListings(steamid, ids);

    // Delete current listings in database
    await this.redis.hdel(this.getCurrentKey(steamid), ...ids);

    // Publish that the listings have been deleted
    this.eventEmitter.emit('current-listings.deleted', {
      steamid,
      ids,
      isActive: false,
    } satisfies CurrentListingsDeletedEvent);

    return result;
  }

  async createListings(token: Token, desired: DesiredListing[]) {
    const listings: ListingDto[] = [];
    const hashes: string[] = [];

    desired.forEach((d) => {
      listings.push(d.getListing());
      hashes.push(d.getHash());
    });

    const steamid = new SteamID(token.steamid64);

    const limits = await this.listingLimitsService.getLimits(steamid);

    const start = Date.now();
    const result = await this._createListings(token, listings);
    const duration = Date.now() - start;

    const ids = new Set<string>();
    const failures = new Map<string, number>();
    let failed = 0;
    for (const listing of result) {
      if (listing.result !== undefined) {
        ids.add(listing.result.id);
      } else {
        // An empty message means the item does not exist, see handleCreatedListings
        const message = listing.error?.message;
        const reason =
          message === '' ? 'Item does not exist' : (message ?? 'Unknown error');
        failures.set(reason, (failures.get(reason) ?? 0) + 1);
        failed++;
      }
    }

    const created = failed > 0 ? `${ids.size} of ${result.length}` : ids.size;
    this.logger.log(`Created ${created} listing(s) in ${duration}ms`);

    if (failed > 0) {
      const reasons = [...failures]
        .map(([reason, count]) => `${reason} (${count})`)
        .join(', ');
      this.logger.warn(`Failed to create ${failed} listing(s): ${reasons}`);
    }

    const mapped: { hash: string; response: BatchCreateListingResponse }[] = [];
    for (const index in result) {
      const hash = hashes[index];
      mapped.push({ hash, response: result[index] });
    }

    await this.handleCreatedListings(steamid, mapped, limits);

    return result;
  }

  private async handleCreatedListings(
    steamid: SteamID,
    responses: { hash: string; response: BatchCreateListingResponse }[],
    limits: ListingLimits,
  ): Promise<void> {
    // Hash -> Listing
    const created: Record<string, Listing> = {};
    // Hash -> Error
    const failed: CurrentListingsCreateFailedEvent['errors'] = {};

    // Listing ID -> Hash
    const ids: Record<string, string> = {};

    let cap: number | undefined = undefined;

    for (let i = 0; i < responses.length; i++) {
      const hash = responses[i].hash;
      const response = responses[i].response;

      if (response.result !== undefined) {
        const result = response.result;

        const previousHash = ids[result.id];
        const duplicate = previousHash !== undefined;
        if (duplicate) {
          // Listing ID already exists
          // Set the id to point to the newest hash
          ids[result.id] = hash;
          // Remove the previous listing
          delete created[previousHash];
          // Add the previous listing to failed
          failed[previousHash] = { error: ListingError.DuplicateListing };
        }

        created[hash] = result;
      } else {
        const errorMessage = response.error?.message ?? null;

        let error: ListingError = ListingError.Unknown;

        const listingCapMatch = errorMessage?.match(
          /\((\d+)\/(\d+)\slistings\)/,
        );

        if (listingCapMatch) {
          error = ListingError.CapExceeded;

          const [, , capStr] = listingCapMatch;
          cap = parseInt(capStr);
        } else if (
          errorMessage ===
          'Listing cap reached; short-circuiting this attempt to create a listing.'
        ) {
          error = ListingError.CapExceeded;
        } else if (
          errorMessage === 'Item is invalid.' ||
          errorMessage?.startsWith('Warning: ')
        ) {
          error = ListingError.InvalidItem;
        } else if (
          errorMessage === '' ||
          errorMessage === 'Item could not be resolved'
        ) {
          // The item is not in backpack.tf's snapshot of the inventory yet
          error = ListingError.ItemDoesNotExist;
        } else if (
          errorMessage === 'Listing value cannot be zero.' ||
          errorMessage === 'Cyclic currency value'
        ) {
          error = ListingError.InvalidCurrencies;
        }

        failed[hash] = { error, message: errorMessage || undefined };
      }
    }

    const createdHashes = Object.keys(created);

    const mapped = this.mapListings(Object.values(created));
    await this.saveTempListings(steamid, mapped);

    const transaction = this.redis.multi();

    // Save current listings to database
    if (createdHashes.length > 0) {
      // Check for listings that already existed
      const existing = await this.getListingsByIds(
        steamid,
        createdHashes.map((hash) => created[hash].id),
      );

      const existingListings = new Set();

      Array.from(existing.values()).forEach((l) => {
        if (l.archived !== true) {
          existingListings.add(l.id);
        }
      });

      const newListings = createdHashes.length - existingListings.size;

      if (newListings > 0) {
        // Add new listings to old limit
        this.listingLimitsService.chainableSaveLimits(transaction, steamid, {
          used: Math.max(newListings + limits.used, 0),
        });
      }

      transaction.hmset(
        this.getCurrentKey(steamid),
        ...createdHashes.flatMap((hash) => [
          created[hash].id,
          pack(created[hash]),
        ]),
      );
    }

    if (cap !== undefined) {
      this.listingLimitsService.chainableSaveLimits(transaction, steamid, {
        cap,
      });

      // Queue limits to be refreshed
      await this.listingLimitsService.refreshLimits(steamid);
    }

    await transaction.exec();

    const promises: Promise<unknown>[] = [];

    if (Object.keys(failed).length > 0) {
      promises.push(
        this.eventEmitter.emitAsync('current-listings.failed', {
          steamid,
          errors: failed,
        } satisfies CurrentListingsCreateFailedEvent),
      );
    }

    if (Object.keys(created).length > 0) {
      promises.push(
        this.eventEmitter.emitAsync('current-listings.created', {
          steamid,
          listings: created,
        } satisfies CurrentListingsCreatedEvent),
      );
    }

    await Promise.all(promises);
  }

  async updateListings(
    token: Token,
    desired: DesiredListing[],
  ): Promise<BatchUpdateListingResponse> {
    const listings: UpdateListingBody[] = [];

    const idToHash = new Map<string, string>();

    desired.forEach((d) => {
      const id = d.getID();
      if (!id) {
        return;
      }

      const listing = d.getListing();

      idToHash.set(id, d.getHash());
      listings.push({
        id,
        body: {
          currencies: listing.currencies,
          details: listing.details,
        },
      });
    });

    const steamid = new SteamID(token.steamid64);

    const start = Date.now();
    const result = await this._updateListings(token, listings);

    this.logger[result.updated.length > 0 ? 'log' : 'debug'](
      `Updated ${result.updated.length} listing(s) in ${Date.now() - start}ms`,
    );

    const updated = new Map<string, Listing>();
    result.updated.forEach((listing) => {
      updated.set(listing.id, listing);
    });

    if (updated.size !== 0) {
      // Update current listings in database
      const current = await this.getListingsByIds(
        steamid,
        Array.from(updated.keys()),
      );

      // Loop through the current listings and overwrite properties with the updated listing
      const overwritten: Listing[] = [];

      for (const [id, listing] of current) {
        overwritten.push({ ...listing, ...updated.get(id) });
      }

      if (overwritten.length > 0) {
        const mapped = this.mapListings(overwritten);

        // Skip listings deleted since they were read
        const written = (await this.redis.eval(
          UPDATE_EXISTING_SCRIPT,
          1,
          this.getCurrentKey(steamid),
          ...Object.entries(mapped).flat(),
        )) as string[];

        await this.saveTempListings(
          steamid,
          Object.fromEntries(written.map((id) => [id, mapped[id]])),
        );
      }
    }

    const mapped = result.updated.reduce(
      (acc, cur) => {
        const hash = idToHash.get(cur.id);
        if (hash) {
          acc[hash] = cur;
        }
        return acc;
      },
      {} as Record<string, Listing>,
    );

    await this.eventEmitter.emitAsync('current-listings.updated', {
      steamid,
      listings: mapped,
    } satisfies CurrentListingsCreatedEvent);

    return result;
  }

  async deleteAllListings(token: Token): Promise<number> {
    const start = Date.now();
    const [active, archived] = await Promise.all([
      this._deleteAllActiveListings(token),
      this._deleteAllArchivedListings(token),
    ]);

    this.logger[active.deleted + archived.deleted > 0 ? 'log' : 'debug'](
      `Deleted ${active.deleted} active and ${archived.deleted} archived listing(s) in ${Date.now() - start}ms`,
    );

    const steamid = new SteamID(token.steamid64);

    const tempKeys = await this.getTempKeys(steamid);

    const transaction = this.redis.multi();

    // Delete all listings in database
    transaction.del(this.getCurrentKey(steamid));

    // Running refreshes must not copy the deleted listings back
    tempKeys.forEach((key) => transaction.del(key));

    // Clear used listings
    this.listingLimitsService.chainableClearUsed(transaction, steamid);

    await transaction.exec();

    this.eventEmitter.emitAsync('current-listings.deleted-all', steamid);

    return active.deleted + archived.deleted;
  }

  async handleListingsResponse(
    job: Job<JobData, unknown, JobType>,
    response: GetListingsResponse,
  ): Promise<void> {
    const steamid = new SteamID(job.data.steamid64);

    if (job.name === JobType.Active) {
      // Update used listings using total returned in the response
      await this.listingLimitsService.saveLimits(steamid, {
        used: response.cursor.total,
      });
    }

    const tempKey = this.getTempCurrentKey(steamid, job.data.start);

    // The page can be older than listings that were just saved or deleted
    const [exists, saved, deleted] = await Promise.all([
      this.redis.exists(tempKey),
      this.redis.smembers(this.getTempSavedKey(tempKey)),
      this.redis.smembers(this.getTempDeletedKey(steamid)),
    ]);
    const skip = new Set([...saved, ...deleted]);
    const results = response.results.filter((l) => !skip.has(l.id));

    const transaction = this.redis.multi();

    // shortcut: not atomic with the read above, use a script if listings still get overwritten
    if (exists && results.length > 0) {
      transaction.hmset(tempKey, this.mapListings(results));
    }

    // Keep the temp key alive while pages are still being fetched
    await transaction
      .expire(tempKey, TEMP_TTL)
      .expire(this.getTempKeysKey(steamid), TEMP_TTL)
      .exec();

    if (response.cursor.skip + response.cursor.limit < response.cursor.total) {
      // Fetch more listings
      return this.createJob(
        job,
        response.cursor.skip + response.cursor.limit,
        response.cursor.limit,
      );
    }
  }

  async handleListingsFetched(steamid: SteamID, time: number): Promise<void> {
    const tempKey = this.getTempCurrentKey(steamid, time);

    // Only a new refresh writes the placeholder, so a removed key that a late write recreated lacks it
    const placeholder = await this.redis.hget(tempKey, TEMP_PLACEHOLDER);

    if (placeholder === null) {
      this.logger.warn(
        'Temp listings of refresh ' +
          time +
          ' are gone, keeping current listings',
      );

      await this.redis.srem(this.getTempKeysKey(steamid), tempKey);
      return;
    }

    // An older refresh that is still running must not replace this one
    const older = (await this.getTempKeys(steamid)).filter(
      (key) => Number(key.split(':').pop()) < time,
    );

    const transaction = this.redis.multi();
    older.forEach((key) => transaction.del(key));

    // Copy the temp key to the current key and remove expiration
    await transaction
      .copy(tempKey, this.getCurrentKey(steamid), 'REPLACE')
      .persist(this.getCurrentKey(steamid))
      .hdel(this.getCurrentKey(steamid), TEMP_PLACEHOLDER)
      .srem(this.getTempKeysKey(steamid), tempKey)
      .exec();

    // Publish that the listings have been refreshed (we don't delete temp key because it will expire anyway)
    await this.eventEmitter.emitAsync('current-listings.refreshed', steamid);
  }

  // Saves listings that are newer than the pages of running refreshes
  private async saveTempListings(
    steamid: SteamID,
    listings: Record<string, Buffer>,
  ): Promise<void> {
    if (Object.keys(listings).length === 0) {
      return;
    }

    const keys = await this.getTempKeys(steamid);

    const transaction = this.redis.multi();

    // Add listings to all temp keys for this steamid
    keys.forEach((key) => {
      transaction
        .hmset(key, listings)
        .sadd(this.getTempSavedKey(key), ...Object.keys(listings))
        .expire(this.getTempSavedKey(key), TEMP_TTL);
    });

    // Recreated listings are no longer deleted
    transaction.srem(this.getTempDeletedKey(steamid), ...Object.keys(listings));

    await transaction.exec();
  }

  // Temp keys of running refreshes, skipping expired ones so they are not recreated
  private async getTempKeys(steamid: SteamID): Promise<string[]> {
    const keys = await this.redis.smembers(this.getTempKeysKey(steamid));

    const exists = await Promise.all(keys.map((key) => this.redis.exists(key)));

    return keys.filter((_, index) => exists[index] === 1);
  }

  private async deleteTempListings(
    steamid: SteamID,
    ids: string[],
  ): Promise<void> {
    if (ids.length === 0) {
      return;
    }

    const keys = await this.getTempKeys(steamid);

    const transaction = this.redis.multi();

    // Remove listings from all temp keys for this steamid
    keys.forEach((key) => {
      transaction.hdel(key, ...ids);
    });

    // Remember deleted listings so stale pages don't add them back
    transaction
      .sadd(this.getTempDeletedKey(steamid), ...ids)
      .expire(this.getTempDeletedKey(steamid), TEMP_TTL);

    await transaction.exec();
  }

  private mapListings(listings: Listing[]): Record<string, Buffer> {
    const mapped: Record<string, Buffer> = {};

    listings.forEach((listing) => {
      mapped[listing.id] = pack(listing);
    });

    return mapped;
  }

  private _createListings(
    token: Token,
    listings: ListingDto[],
  ): Promise<BatchCreateListingResponse[]> {
    return firstValueFrom(
      this.httpService.post<BatchCreateListingResponse[]>(
        'https://api.backpack.tf/api/v2/classifieds/listings/batch',
        listings,
        {
          headers: {
            'X-Auth-Token': token.value,
          },
          timeout: 60000,
        },
      ),
    ).then((response) => {
      return response.data;
    });
  }

  private _updateListings(
    token: Token,
    listings: UpdateListingBody[],
  ): Promise<BatchUpdateListingResponse> {
    return firstValueFrom(
      this.httpService.patch<BatchUpdateListingResponse>(
        'https://api.backpack.tf/api/v2/classifieds/listings/batch',
        listings,
        {
          headers: {
            'X-Auth-Token': token.value,
          },
          timeout: 60000,
        },
      ),
    ).then((response) => {
      return response.data;
    });
  }

  private _deleteListings(
    token: Token,
    ids: string[],
  ): Promise<BatchDeleteListingResponse> {
    return firstValueFrom(
      this.httpService.delete<BatchDeleteListingResponse>(
        'https://api.backpack.tf/api/v2/classifieds/listings/batch',
        {
          data: {
            ids,
          },
          headers: {
            'X-Auth-Token': token.value,
          },
          timeout: 60000,
        },
      ),
    ).then((response) => {
      return response.data;
    });
  }

  private _deleteArchivedListings(
    token: Token,
    ids: string[],
  ): Promise<BatchDeleteListingResponse> {
    return firstValueFrom(
      this.httpService.delete<BatchDeleteListingResponse>(
        'https://api.backpack.tf/api/v2/classifieds/archive/batch',
        {
          data: {
            ids,
          },
          headers: {
            'X-Auth-Token': token.value,
          },
          timeout: 60000,
        },
      ),
    ).then((response) => {
      return response.data;
    });
  }

  private _deleteAllActiveListings(
    token: Token,
  ): Promise<DeleteAllListingsResponse> {
    return firstValueFrom(
      this.httpService.delete<DeleteAllListingsResponse>(
        'https://api.backpack.tf/api/v2/classifieds/listings',
        {
          headers: {
            'X-Auth-Token': token.value,
          },
          timeout: 60000,
        },
      ),
    ).then((response) => {
      return response.data;
    });
  }

  private _deleteAllArchivedListings(
    token: Token,
  ): Promise<DeleteAllListingsResponse> {
    return firstValueFrom(
      this.httpService.delete<DeleteAllListingsResponse>(
        'https://api.backpack.tf/api/v2/classifieds/archive',
        {
          headers: {
            'X-Auth-Token': token.value,
          },
          timeout: 60000,
        },
      ),
    ).then((response) => {
      return response.data;
    });
  }

  fetchActiveListings(
    token: Token,
    skip?: number,
    limit = 1000,
  ): Promise<GetListingsResponse> {
    return firstValueFrom(
      this.httpService.get<GetListingsResponse>(
        'https://api.backpack.tf/api/v2/classifieds/listings',
        {
          params: {
            skip,
            limit,
          },
          headers: {
            'X-Auth-Token': token.value,
          },
          timeout: 60000,
        },
      ),
    ).then((response) => {
      return response.data;
    });
  }

  fetchArchivedListings(
    token: Token,
    skip?: number,
    limit = 1000,
  ): Promise<GetListingsResponse> {
    return firstValueFrom(
      this.httpService.get<GetListingsResponse>(
        'https://api.backpack.tf/api/v2/classifieds/archive',
        {
          params: {
            skip,
            limit,
          },
          headers: {
            'X-Auth-Token': token.value,
          },
          timeout: 60000,
        },
      ),
    ).then((response) => {
      return response.data;
    });
  }

  private getCurrentKey(steamid: SteamID): string {
    return `listings:current:${steamid.getSteamID64()}`;
  }

  private getTempCurrentKey(steamid: SteamID, time: number): string {
    return this.getCurrentKey(steamid) + ':' + time;
  }

  private getTempKeysKey(steamid: SteamID): string {
    return `listings:temp:${steamid.getSteamID64()}`;
  }

  private getTempSavedKey(tempKey: string): string {
    return tempKey + ':saved';
  }

  private getTempDeletedKey(steamid: SteamID): string {
    return this.getTempKeysKey(steamid) + ':deleted';
  }

  getCurrentShouldNotDeleteEntryKey(steamid: SteamID): string {
    return `listings:current:keep:${steamid.getSteamID64()}`;
  }
}
