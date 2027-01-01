import { RedisService } from '@liaoliaots/nestjs-redis';
import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { Item } from '@tf2-automatic/bot-data';
import {
  InventoryLoadedEvent,
  INVENTORY_LOADED_EVENT,
  InventoryResponse,
  INVENTORY_CHANGED_EVENT,
  InventoryChangedEvent,
  InventoryChangedEventReason,
} from '@tf2-automatic/bot-manager-data';
import { ChainableCommander, Redis } from 'ioredis';
import SteamID from 'steamid';
import { LockDuration, Locker } from '@tf2-automatic/locking';
import { pack, unpack } from 'msgpackr';
import { RelayService } from '@tf2-automatic/nestjs-relay';
import {
  InventoryData,
  InventoryIdentifier,
  InventoryProgress,
  InventoryResult,
} from './inventories.types';

export const INVENTORY_EXPIRE_TIME = 600;

// Lost and gained items must be remembered for longer than a load, and until late exchange details arrive
export const INVENTORY_EVENTS_EXPIRE_TIME = 1800;

// Counted from the first page. Must be shorter than the time that lost and gained items are remembered
export const INVENTORY_PAGES_EXPIRE_TIME = 1200;

// Caches inventories, and remembers lost and gained items to correct an inventory that was loading
@Injectable()
export class InventoryCacheService {
  private readonly redis: Redis = this.redisService.getOrThrow();

  private readonly locker = new Locker(this.redis);

  constructor(
    private readonly redisService: RedisService,
    private readonly relayService: RelayService,
  ) {}

  async saveInventory(
    steamid: SteamID,
    appid: number,
    contextid: string,
    result: InventoryResult,
  ): Promise<void> {
    const save: InventoryData = {
      timestamp: result.timestamp,
      bot: result.bot,
    };

    if (result.error) {
      save.error = pack(result.error);
    }

    const identifier = { steamid64: steamid.getSteamID64(), appid, contextid };
    const key = this.getKey(identifier);

    // Save inventory in Redis and event in outbox
    await this.locker.using([key], LockDuration.SHORT, async (signal) => {
      const items = result.result
        ? await this.applyEvents(identifier, result.result, result.timestamp)
        : [];

      if (signal.aborted) {
        throw signal.error;
      }

      for (const item of items) {
        save[`item:${item.assetid}`] = pack(item);
      }

      const ttl = result.ttl ?? INVENTORY_EXPIRE_TIME;

      const multi = this.redis
        .multi()
        .del(key, this.getPagesKey(identifier))
        .hset(key, save);
      if (ttl > -1) {
        multi.expire(key, ttl);
      }

      if (result.result) {
        const event = {
          steamid64: steamid.getSteamID64(),
          appid,
          contextid,
          timestamp: result.timestamp,
          itemCount: items.length,
        } satisfies InventoryLoadedEvent['data'];

        this.relayService.publishEvent<InventoryLoadedEvent>(
          multi,
          INVENTORY_LOADED_EVENT,
          event,
          steamid,
        );
      }

      await multi.exec();
    });
  }

  // Returns null if the job must start from the first page
  async getProgress(
    identifier: InventoryIdentifier,
    job: number,
  ): Promise<InventoryProgress | null> {
    const raw = await this.redis.hget(this.getPagesKey(identifier), 'progress');
    const progress: InventoryProgress | null = raw ? JSON.parse(raw) : null;
    return progress?.job === job ? progress : null;
  }

  async saveProgress(
    identifier: InventoryIdentifier,
    progress: InventoryProgress,
    page?: Item[],
  ): Promise<void> {
    const key = this.getPagesKey(identifier);

    await this.redis
      .multi()
      .hset(key, {
        progress: JSON.stringify(progress),
        ...(page && { [`page:${progress.pages}`]: pack(page) }),
      })
      // Also deletes the key if the earlier pages expired
      .expireat(key, progress.timestamp + INVENTORY_PAGES_EXPIRE_TIME)
      .exec();
  }

  async getPages(
    identifier: InventoryIdentifier,
    pages: number,
  ): Promise<Item[]> {
    const fields = Array.from({ length: pages }, (_, i) => `page:${i + 1}`);
    const saved = await this.redis.hmgetBuffer(
      this.getPagesKey(identifier),
      ...fields,
    );

    return saved.flatMap((page) => {
      if (page === null) {
        throw new Error('The pages of the inventory expired');
      }
      return unpack(page) as Item[];
    });
  }

  async deletePages(identifier: InventoryIdentifier): Promise<void> {
    await this.redis.del(this.getPagesKey(identifier));
  }

  // Corrects an inventory from Steam with the items that were lost and gained while it loaded
  private async applyEvents(
    identifier: InventoryIdentifier,
    items: Item[],
    loadStartedAt: number,
  ): Promise<Item[]> {
    // Older changes are already in the inventory from Steam
    const [lost, gained] = await Promise.all([
      this.getLostAssetIds(identifier, loadStartedAt),
      this.redis.zrangebyscoreBuffer(
        this.getGainedKey(identifier),
        loadStartedAt,
        '+inf',
      ),
    ]);

    const result = new Map<string, Item>();
    for (const raw of gained) {
      const item = unpack(raw) as Item;
      result.set(item.assetid, item);
    }

    // The item from Steam wins over the one from the trade
    items.forEach((item) => result.set(item.assetid, item));

    lost.forEach((assetid) => {
      // Only a part of a stack may be lost, so keep what Steam returned
      if ((result.get(assetid)?.amount ?? 1) === 1) {
        result.delete(assetid);
      }
    });

    return [...result.values()];
  }

  private async getLostAssetIds(
    identifier: InventoryIdentifier,
    since: number | '-inf' = '-inf',
  ): Promise<Set<string>> {
    return new Set(
      await this.redis.zrangebyscore(
        this.getLostKey(identifier),
        since,
        '+inf',
      ),
    );
  }

  private saveEvents(
    multi: ChainableCommander,
    key: string,
    members: (string | Buffer)[],
  ): void {
    if (members.length === 0) {
      return;
    }

    const now = Math.floor(Date.now() / 1000);
    multi
      .zadd(key, ...members.flatMap((member) => [now, member]))
      .zremrangebyscore(key, '-inf', now - INVENTORY_EVENTS_EXPIRE_TIME)
      .expire(key, INVENTORY_EVENTS_EXPIRE_TIME);
  }

  async deleteInventory(
    steamid: SteamID,
    appid: number,
    contextid: string,
  ): Promise<void> {
    const key = this.getKey({
      steamid64: steamid.getSteamID64(),
      appid,
      contextid,
    });

    return this.locker.using([key], LockDuration.SHORT, async () => {
      await this.redis.del(key);
    });
  }

  async getInventory(
    steamid: SteamID,
    appid: number,
    contextid: string,
    tradableOnly = true,
  ): Promise<InventoryResponse> {
    const key = this.getKey({
      steamid64: steamid.getSteamID64(),
      appid,
      contextid,
    });

    const [ttl, object] = await Promise.all([
      this.redis.ttl(key),
      this.redis.hgetallBuffer(key),
    ]);

    if (ttl === -2 || object === null) {
      // Inventory is not in the cache
      throw new NotFoundException('Inventory not found');
    }

    if (object.error) {
      const error = unpack(object.error);
      throw new HttpException(error.message, error.statusCode);
    }

    const items: Item[] = [];
    let timestamp = 0;

    for (const key in object) {
      if (key === 'timestamp') {
        timestamp = parseInt(object[key].toString());
      } else if (key.startsWith('item:')) {
        items.push(unpack(object[key]));
      }
    }

    if (timestamp === 0) {
      throw new NotFoundException('Inventory not found');
    }

    return {
      timestamp,
      ttl,
      items: tradableOnly
        ? items.filter((item) => item?.tradable === true)
        : items,
    };
  }

  async updateInventory(
    identifier: InventoryIdentifier,
    lost: string[],
    gained: Item[],
    reason: InventoryChangedEventReason,
  ) {
    const key = this.getKey(identifier);

    return this.locker.using([key], LockDuration.SHORT, async (signal) => {
      const assetids = [...lost, ...gained.map((item) => item.assetid)];
      // Asset ids are unique, so an item that was lost at any time does not come back
      const [[timestamp, error, ...items], lostBefore] = await Promise.all([
        this.redis.hmgetBuffer(
          key,
          'timestamp',
          'error',
          ...assetids.map((assetid) => 'item:' + assetid),
        ),
        gained.length > 0
          ? this.getLostAssetIds(identifier)
          : new Set<string>(),
      ]);

      if (signal.aborted) {
        throw signal.error;
      }

      const cached = new Map(assetids.map((assetid, i) => [assetid, items[i]]));
      const allLost = new Set([...lostBefore, ...lost]);
      // The details of a trade can arrive after its items were lost again
      const gainedToAdd = gained.filter((item) => !allLost.has(item.assetid));

      const multi = this.redis.multi();

      // Save the events even if there is no inventory, because it may be loading
      this.saveEvents(multi, this.getLostKey(identifier), lost);
      this.saveEvents(
        multi,
        this.getGainedKey(identifier),
        gainedToAdd.map((item) => pack(item)),
      );

      // Can't update inventory if one does not exist, or if the last load failed
      if (timestamp && !error) {
        if (gainedToAdd.length > 0) {
          multi.hmset(
            key,
            ...gainedToAdd.flatMap((item) => [
              'item:' + item.assetid,
              pack(item),
            ]),
          );
        }

        if (lost.length > 0) {
          multi.hdel(key, ...lost.map((assetid) => 'item:' + assetid));
        }

        const newlyLost = lost.flatMap((assetid) => {
          const item = cached.get(assetid);
          return item ? [unpack(item) as Item] : [];
        });
        const newlyGained = gainedToAdd.filter(
          (item) => !cached.get(item.assetid),
        );

        if (newlyLost.length > 0 || newlyGained.length > 0) {
          this.relayService.publishEvent<InventoryChangedEvent>(
            multi,
            INVENTORY_CHANGED_EVENT,
            {
              steamid64: identifier.steamid64,
              appid: identifier.appid,
              contextid: identifier.contextid,
              gained: newlyGained,
              lost: newlyLost,
              reason,
            },
            new SteamID(identifier.steamid64),
          );
        }
      }

      await multi.exec();
    });
  }

  private getKey(data: InventoryIdentifier) {
    return `inventory:${data.steamid64}:${data.appid}:${data.contextid}`;
  }

  private getPagesKey(data: InventoryIdentifier) {
    return `inventory-pages:${data.steamid64}:${data.appid}:${data.contextid}`;
  }

  private getLostKey(data: InventoryIdentifier) {
    return `inventory-lost:${data.steamid64}:${data.appid}:${data.contextid}`;
  }

  private getGainedKey(data: InventoryIdentifier) {
    return `inventory-gained:${data.steamid64}:${data.appid}:${data.contextid}`;
  }
}
