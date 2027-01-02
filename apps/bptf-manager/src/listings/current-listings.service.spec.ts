import { RedisService } from '@liaoliaots/nestjs-redis';
import { HttpService } from '@nestjs/axios';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Listing, ListingError } from '@tf2-automatic/bptf-manager-data';
import { pack, unpack } from 'msgpackr';
import SteamID from 'steamid';
import { DesiredListing } from './classes/desired-listing.class';
import { CurrentListingsService } from './current-listings.service';
import { ListingLimitsService } from './listing-limits.service';
import { mock } from '@tf2-automatic/testing';

jest.mock('bullmq', () => ({
  ...jest.requireActual('bullmq'),
  FlowProducer: jest.fn(),
}));

describe('CurrentListingsService', () => {
  const steamid = new SteamID('76561198120070906');

  it('saves updated listings to current listings', async () => {
    const current: Listing = {
      id: 'L1',
      currencies: { keys: 1 },
      item: {},
      archived: false,
      listedAt: 0,
      bumpedAt: 0,
    };

    const redis = {
      hmgetBuffer: jest.fn().mockResolvedValue([pack(current)]),
      eval: jest.fn().mockResolvedValue(['L1']),
    };

    const service = new CurrentListingsService(
      { getOrThrow: () => redis } as unknown as RedisService,
      {} as HttpService,
      { emitAsync: jest.fn() } as unknown as EventEmitter2,
      {} as ListingLimitsService,
      {} as never,
    );

    // Private methods that call backpack.tf / write temporary listings
    const internals = service as unknown as {
      _updateListings: () => Promise<unknown>;
      saveTempListings: (
        s: SteamID,
        l: Record<string, Buffer>,
      ) => Promise<void>;
    };
    jest.spyOn(internals, '_updateListings').mockResolvedValue({
      updated: [{ ...current, currencies: { keys: 2 } }],
      errors: [],
    });
    const temp = jest
      .spyOn(internals, 'saveTempListings')
      .mockResolvedValue(undefined);

    const desired = new DesiredListing(
      steamid,
      { id: '1', currencies: { keys: 2 } },
      0,
    ).setID('L1');

    await service.updateListings(
      { steamid64: steamid.getSteamID64(), value: 'token' },
      [desired],
    );

    expect(redis.eval).toHaveBeenCalledTimes(1);
    const [, , key, id, saved] = redis.eval.mock.calls[0];
    expect(key).toBe('listings:current:' + steamid.getSteamID64());
    expect(id).toBe('L1');
    expect(unpack(saved)).toEqual({ ...current, currencies: { keys: 2 } });
    expect(Object.keys(temp.mock.calls[0][1])).toEqual(['L1']);
  });

  it.each([
    ['', ListingError.ItemDoesNotExist],
    ['Item could not be resolved', ListingError.ItemDoesNotExist],
    ['Something new', ListingError.Unknown],
  ])('maps %j to an error and keeps the message', async (message, error) => {
    const redis = { multi: () => ({ exec: jest.fn() }) };
    const emitAsync = jest.fn();

    const service = new CurrentListingsService(
      { getOrThrow: () => redis } as unknown as RedisService,
      {} as HttpService,
      { emitAsync } as unknown as EventEmitter2,
      {
        getLimits: jest.fn().mockResolvedValue({ cap: 10, used: 0 }),
      } as unknown as ListingLimitsService,
      {} as never,
    );

    const internals = service as unknown as {
      _createListings: () => Promise<unknown>;
      saveTempListings: () => Promise<void>;
    };
    jest
      .spyOn(internals, '_createListings')
      .mockResolvedValue([{ error: { message } }]);
    jest.spyOn(internals, 'saveTempListings').mockResolvedValue(undefined);

    const desired = new DesiredListing(
      steamid,
      { id: '1', currencies: { keys: 2 } },
      0,
    );

    await service.createListings(
      { steamid64: steamid.getSteamID64(), value: 'token' },
      [desired],
    );

    expect(emitAsync).toHaveBeenCalledWith('current-listings.failed', {
      steamid,
      errors: {
        [desired.getHash()]: { error, message: message || undefined },
      },
    });
  });

  it('does not re-add listings deleted while updating', async () => {
    const current: Listing = {
      id: 'L1',
      currencies: { keys: 1 },
      item: {},
      archived: false,
      listedAt: 0,
      bumpedAt: 0,
    };

    // The script finds nothing left to write
    const redis = {
      hmgetBuffer: jest.fn().mockResolvedValue([pack(current)]),
      eval: jest.fn().mockResolvedValue([]),
    };

    const service = new CurrentListingsService(
      { getOrThrow: () => redis } as unknown as RedisService,
      {} as HttpService,
      { emitAsync: jest.fn() } as unknown as EventEmitter2,
      {} as ListingLimitsService,
      {} as never,
    );

    const internals = service as unknown as {
      _updateListings: () => Promise<unknown>;
      saveTempListings: (
        s: SteamID,
        l: Record<string, Buffer>,
      ) => Promise<void>;
    };
    jest.spyOn(internals, '_updateListings').mockResolvedValue({
      updated: [{ ...current, currencies: { keys: 2 } }],
      errors: [],
    });
    const temp = jest
      .spyOn(internals, 'saveTempListings')
      .mockResolvedValue(undefined);

    await service.updateListings(
      { steamid64: steamid.getSteamID64(), value: 'token' },
      [
        new DesiredListing(
          steamid,
          { id: '1', currencies: { keys: 2 } },
          0,
        ).setID('L1'),
      ],
    );

    expect(temp).toHaveBeenCalledWith(steamid, {});
  });

  describe('refreshing listings', () => {
    const listing = (id: string): Listing => ({
      id,
      currencies: { keys: 1 },
      item: {},
      archived: false,
      listedAt: 0,
      bumpedAt: 0,
    });

    const prefix = 'tf2-automatic:bptf-manager:data:';
    const start = 1000;
    const steamid64 = steamid.getSteamID64();
    const currentKey = prefix + 'listings:current:' + steamid64;
    const tempKey = 'listings:current:' + steamid64 + ':' + start;

    const job = {
      name: 'active',
      data: { steamid64: steamid.getSteamID64(), start },
    } as never;

    // Starts a refresh at `start` on an in-memory Redis
    async function startRefresh() {
      const { redis, hashes } = mock.createMemoryRedis(prefix);

      const service = new CurrentListingsService(
        { getOrThrow: () => redis } as unknown as RedisService,
        {} as HttpService,
        { emit: jest.fn(), emitAsync: jest.fn() } as unknown as EventEmitter2,
        { saveLimits: jest.fn() } as unknown as ListingLimitsService,
        {} as never,
      );

      const internals = service as unknown as {
        producer: { add: jest.Mock };
        _deleteArchivedListings: () => Promise<unknown>;
        saveTempListings: (
          steamid: SteamID,
          listings: Record<string, Buffer>,
        ) => Promise<void>;
        deleteTempListings: (steamid: SteamID, ids: string[]) => Promise<void>;
      };
      internals.producer = { add: jest.fn() };

      const now = jest.spyOn(Date, 'now').mockReturnValue(start);
      await service.refreshListings(steamid);
      now.mockRestore();

      return { service, internals, hashes };
    }

    it('keeps listings created and deleted while refreshing', async () => {
      const { service, internals, hashes } = await startRefresh();

      // Created and deleted before the page, which still has L2 and lacks L3
      await internals.saveTempListings(steamid, { L3: pack(listing('L3')) });
      await internals.deleteTempListings(steamid, ['L2']);

      await service.handleListingsResponse(job, {
        results: [listing('L1'), listing('L2')],
        cursor: { skip: 0, limit: 100, total: 2 },
      } as never);

      await service.handleListingsFetched(steamid, start);

      const current = hashes.get(
        prefix + 'listings:current:' + steamid.getSteamID64(),
      );
      expect(Array.from(current?.keys() ?? []).sort()).toEqual(['L1', 'L3']);
    });

    it('does not overwrite a newer update with a late page', async () => {
      const { service, internals, hashes } = await startRefresh();

      const updated = { ...listing('L1'), currencies: { keys: 2 } };
      await internals.saveTempListings(steamid, { L1: pack(updated) });

      // The page was fetched before the update
      await service.handleListingsResponse(job, {
        results: [listing('L1'), listing('L2')],
        cursor: { skip: 0, limit: 100, total: 2 },
      } as never);

      await service.handleListingsFetched(steamid, start);

      const current = hashes.get(currentKey);
      expect(unpack(current?.get('L1') as Buffer)).toEqual(updated);
      expect(current?.has('L2')).toBe(true);
    });

    it('only saves a page to the refresh that fetched it', async () => {
      const { service, hashes } = await startRefresh();

      const now = jest.spyOn(Date, 'now').mockReturnValue(start + 1);
      await service.refreshListings(steamid);
      now.mockRestore();

      await service.handleListingsResponse(job, {
        results: [listing('L1')],
        cursor: { skip: 0, limit: 100, total: 1 },
      } as never);

      const other = 'listings:current:' + steamid64 + ':' + (start + 1);
      expect(hashes.get(prefix + tempKey)?.has('L1')).toBe(true);
      expect(hashes.get(prefix + other)?.has('L1')).toBe(false);
    });

    it('does not replace a newer refresh with an older one', async () => {
      const { service, hashes } = await startRefresh();

      const now = jest.spyOn(Date, 'now').mockReturnValue(start + 1);
      await service.refreshListings(steamid);
      now.mockRestore();

      const newer = { name: 'active', data: { steamid64, start: start + 1 } };
      const page = (id: string) =>
        ({
          results: [listing(id)],
          cursor: { skip: 0, limit: 100, total: 1 },
        }) as never;

      await service.handleListingsResponse(job, page('L1'));
      await service.handleListingsResponse(newer as never, page('L2'));

      await service.handleListingsFetched(steamid, start + 1);
      await service.handleListingsFetched(steamid, start);

      expect(Array.from(hashes.get(currentKey)?.keys() ?? [])).toEqual(['L2']);
    });

    it('keeps current listings when a late write recreated the temp key', async () => {
      const { service, hashes } = await startRefresh();

      hashes.set(currentKey, new Map([['L1', pack(listing('L1'))]]));
      hashes.set(prefix + tempKey, new Map([['L2', pack(listing('L2'))]]));

      await service.handleListingsFetched(steamid, start);

      expect(Array.from(hashes.get(currentKey)?.keys() ?? [])).toEqual(['L1']);
    });

    it('does not re-add archived listings deleted while refreshing', async () => {
      const { service, internals, hashes } = await startRefresh();

      const page = {
        results: [listing('L1'), listing('L2'), listing('L3')],
        cursor: { skip: 0, limit: 100, total: 3 },
      } as never;
      const token = { steamid64, value: 'token' };
      jest
        .spyOn(internals, '_deleteArchivedListings')
        .mockResolvedValue({ deleted: 1 });

      // Deleted before and after the page
      await service.deleteArchivedListings(token, ['L1']);
      await service.handleListingsResponse(job, page);
      await service.deleteArchivedListings(token, ['L2']);

      await service.handleListingsFetched(steamid, start);

      expect(Array.from(hashes.get(currentKey)?.keys() ?? [])).toEqual(['L3']);
    });

    it('keeps current listings when the temp key expired', async () => {
      const { service, internals, hashes } = await startRefresh();

      hashes.set(currentKey, new Map([['L1', pack(listing('L1'))]]));

      // The temp key expired but is still tracked
      hashes.delete(prefix + tempKey);

      await internals.saveTempListings(steamid, { L2: pack(listing('L2')) });
      expect(hashes.has(prefix + tempKey)).toBe(false);

      await service.handleListingsFetched(steamid, start);
      expect(Array.from(hashes.get(currentKey)?.keys() ?? [])).toEqual(['L1']);
    });
  });
});
