import { RedisService } from '@liaoliaots/nestjs-redis';
import { HttpService } from '@nestjs/axios';
import {
  HttpException,
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import {
  BOT_EXCHANGE_NAME,
  ExchangeDetailsItem,
  INVENTORIES_BASE_URL,
  Inventory,
  INVENTORY_PATH,
  Item,
  TF2LostEvent,
  TF2_LOST_EVENT,
  TradeChangedEvent,
  TRADE_CHANGED_EVENT,
} from '@tf2-automatic/bot-data';
import {
  Bot,
  BOT_MANAGER_EXCHANGE_NAME,
  ExchangeDetailsEvent,
  EXCHANGE_DETAILS_EVENT,
  InventoryLoadedEvent,
  INVENTORY_LOADED_EVENT,
  InventoryResponse,
  INVENTORY_CHANGED_EVENT,
  InventoryChangedEvent,
  InventoryChangedEventReason,
} from '@tf2-automatic/bot-manager-data';
import { ChainableCommander, Redis } from 'ioredis';
import { firstValueFrom } from 'rxjs';
import SteamUser from 'steam-user';
import SteamID from 'steamid';
import { NestEventsService } from '@tf2-automatic/nestjs-events';
import { EnqueueInventoryDto } from '@tf2-automatic/dto';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { LockDuration, Locker } from '@tf2-automatic/locking';
import { pack, unpack } from 'msgpackr';
import { RelayService } from '@tf2-automatic/nestjs-relay';
import { ClsService } from 'nestjs-cls';
import { CustomJob, QueueManagerWithEvents } from '@tf2-automatic/queue';
import {
  InventoryData,
  InventoryJobData,
  InventoryResult,
} from './inventories.types';
import { getBotUrl } from '../heartbeats/heartbeats.utils';

interface InventoryIdentifier {
  steamid64: string;
  appid: number;
  contextid: string;
}

export const INVENTORY_EXPIRE_TIME = 600;

// Must be longer than the longest load, and than the time until exchange details arrive
export const INVENTORY_EVENTS_EXPIRE_TIME = 1800;

// Steam can return an old inventory right after a trade, and its clock can be different
export const TRADE_TIME_MARGIN = 60;

@Injectable()
export class InventoriesService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly locker: Locker;

  private readonly queueManager: QueueManagerWithEvents<
    InventoryJobData['options'],
    InventoryJobData
  >;

  private readonly redis: Redis = this.redisService.getOrThrow();

  constructor(
    private readonly redisService: RedisService,
    private readonly httpService: HttpService,
    private readonly eventsService: NestEventsService,
    @InjectQueue('inventories')
    queue: Queue<CustomJob<InventoryJobData>>,
    private readonly relayService: RelayService,
    cls: ClsService,
  ) {
    this.locker = new Locker(this.redis);

    this.queueManager = new QueueManagerWithEvents(queue, cls);
  }

  async onApplicationBootstrap() {
    // TODO: For some reason we can't do `autorun: false` and then call
    // `this.inventoryQueueEvents.run()`

    await this.eventsService.subscribe<TF2LostEvent | TradeChangedEvent>(
      'bot-manager.delete-inventory-items',
      BOT_EXCHANGE_NAME,
      [TF2_LOST_EVENT, TRADE_CHANGED_EVENT],
      (event) => this.handleDeleteInventoryItems(event),
      {
        retry: true,
      },
    );

    await this.eventsService.subscribe<ExchangeDetailsEvent>(
      'bot-manager.update-inventory-items',
      BOT_MANAGER_EXCHANGE_NAME,
      [EXCHANGE_DETAILS_EVENT],
      (event) => this.handleAddInventoryItems(event),
      {
        retry: true,
      },
    );
  }

  async onModuleDestroy() {
    return this.queueManager.close();
  }

  async addJob(
    steamid: SteamID,
    appid: number,
    contextid: string,
    dto: EnqueueInventoryDto,
  ) {
    return this.queueManager.addJob(
      this.getJobId(steamid, appid, contextid),
      'load',
      {
        steamid64: steamid.getSteamID64(),
        appid,
        contextid,
        ttl: dto.ttl,
      },
      dto,
    );
  }

  async getInventoryFromBot(
    bot: Bot,
    steamid: SteamID,
    appid: number,
    contextid: string,
  ): Promise<Inventory> {
    const response = await firstValueFrom(
      this.httpService.get<Inventory>(
        `${getBotUrl(bot)}${INVENTORIES_BASE_URL}${INVENTORY_PATH}`
          .replace(':steamid', steamid.getSteamID64())
          .replace(':appid', appid.toString())
          .replace(':contextid', contextid),
        { params: { tradableOnly: false } },
      ),
    );

    return response.data;
  }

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
    const key = this.getKeyFromObject(identifier);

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

      const multi = this.redis.multi().del(key).hset(key, save);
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

  // Corrects an inventory from Steam with the items that were lost and gained while it loaded
  private async applyEvents(
    identifier: InventoryIdentifier,
    items: Item[],
    loadedAt: number,
  ): Promise<Item[]> {
    // Steam already included older changes
    const since = loadedAt - TRADE_TIME_MARGIN;
    const [lost, gained] = await Promise.all([
      this.getLostAssetIds(identifier, since),
      this.redis.zrangebyscoreBuffer(
        this.getGainedKey(identifier),
        since,
        '+inf',
      ),
    ]);

    // Only a part of a stack may be lost, so keep what Steam returned
    const result = items.filter(
      (item) => !lost.has(item.assetid) || item.amount > 1,
    );

    const assetids = new Set(items.map((item) => item.assetid));
    for (const raw of gained) {
      const item = unpack(raw) as Item;
      if (!assetids.has(item.assetid) && !lost.has(item.assetid)) {
        assetids.add(item.assetid);
        result.push(item);
      }
    }

    return result;
  }

  // Asset ids are unique, so an item that was lost does not come back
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
    events: [time: number, member: string | Buffer][],
  ): void {
    if (events.length === 0) {
      return;
    }

    const oldest = Math.floor(Date.now() / 1000) - INVENTORY_EVENTS_EXPIRE_TIME;
    multi
      .zadd(key, ...events.flat())
      .zremrangebyscore(key, '-inf', oldest)
      .expire(key, INVENTORY_EVENTS_EXPIRE_TIME);
  }

  async deleteInventory(
    steamid: SteamID,
    appid: number,
    contextid: string,
  ): Promise<void> {
    const key = this.getKey(steamid.getSteamID64(), appid, contextid);

    return this.locker.using([key], LockDuration.SHORT, async () => {
      await this.redis.del(key);
    });
  }

  async removeJob(
    steamid: SteamID,
    appid: number,
    contextid: string,
  ): Promise<void> {
    await this.queueManager.removeJobById(
      this.getJobId(steamid, appid, contextid),
    );
  }

  async fetchInventory(
    steamid: SteamID,
    appid: number,
    contextid: string,
    useCache = true,
    tradableOnly = true,
    ttl = INVENTORY_EXPIRE_TIME,
  ): Promise<InventoryResponse> {
    if (useCache) {
      try {
        const inventory = await this.getInventoryFromCache(
          steamid,
          appid,
          contextid,
          tradableOnly,
        );

        return inventory;
      } catch (err) {
        if (!(err instanceof NotFoundException)) {
          throw err;
        }

        // Inventory is not in the cache
      }
    }

    // Add the job to the queue. I believe that if it is already in the queue
    // then it will not be replaced
    const job = await this.addJob(steamid, appid, contextid, {
      ttl,
    });

    // Wait for it to finish
    await this.queueManager.waitUntilFinished(job, 10000);

    return this.getInventoryFromCache(steamid, appid, contextid, tradableOnly);
  }

  async getInventoryFromCache(
    steamid: SteamID,
    appid: number,
    contextid: string,
    tradableOnly = true,
  ): Promise<InventoryResponse> {
    const inventory = await this.fetchInventoryFromCache(
      steamid,
      appid,
      contextid,
    );

    const items = tradableOnly
      ? inventory.items.filter((item) => item?.tradable === true)
      : inventory.items;

    return {
      timestamp: inventory.timestamp,
      ttl: inventory.ttl,
      items,
    };
  }

  private async fetchInventoryFromCache(
    steamid: SteamID,
    appid: number,
    contextid: string,
  ): Promise<InventoryResponse> {
    const key = this.getKey(steamid.getSteamID64(), appid, contextid);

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
      items,
    };
  }

  private async handleDeleteInventoryItems(
    event: TF2LostEvent | TradeChangedEvent,
  ): Promise<void> {
    switch (event.type) {
      case TRADE_CHANGED_EVENT:
        return this.handleOfferChanged(event);
      case TF2_LOST_EVENT:
        return this.handleItemLost(event);
    }
  }

  private addAssetIds(
    result: Record<string, string[]>,
    steamid: SteamID,
    appid: number,
    contextid: string,
    assetids: string[],
  ) {
    assetids.forEach((assetid) => {
      const key = pack({
        steamid64: steamid.getSteamID64(),
        appid: appid,
        contextid: contextid,
      } satisfies InventoryIdentifier).toString('base64');

      result[key] = result[key] ?? [];
      result[key].push(assetid);
    });
  }

  private addItems(
    result: Record<string, Item[]>,
    steamid: SteamID,
    items: Item[],
  ) {
    items.reduce((acc, cur) => {
      const key = pack({
        steamid64: steamid.getSteamID64(),
        appid: cur.appid,
        contextid: cur.contextid,
      } satisfies InventoryIdentifier).toString('base64');

      acc[key] = acc[key] ?? [];
      acc[key].push(cur);
      return acc;
    }, result);
  }

  private async handleAddInventoryItems(
    event: ExchangeDetailsEvent,
  ): Promise<void> {
    const gainedItems: Record<string, Item[]> = {};
    const lostItems: Record<string, string[]> = {};

    const ourSteamID = new SteamID(event.metadata.steamid64 as string);
    const theirSteamID = new SteamID(event.data.offer.partner);

    const receivedItems = event.data.details.receivedItems;
    const sentItems = event.data.details.sentItems;

    const isRollback = [...receivedItems, ...sentItems].some(
      (item) => item.rollback_new_assetid || item.rollback_new_contextid,
    );

    const addItems = (
      // Account that received the items
      receiver: SteamID,
      // Account that sent the items
      sender: SteamID,
      items: ExchangeDetailsItem[],
    ) => {
      items.forEach((item) => {
        if (item.rollback_new_assetid || item.rollback_new_contextid) {
          // Item is rolled back, it is moved from receiver to sender

          // Receiver held the item under its new ids, sender lost the original
          this.addAssetIds(
            lostItems,
            receiver,
            item.appid,
            item.new_contextid ?? item.contextid,
            [item.new_assetid ?? item.assetid],
          );
          this.addAssetIds(lostItems, sender, item.appid, item.contextid, [
            item.assetid,
          ]);

          if (item.rollback_new_assetid) {
            item.assetid = item.rollback_new_assetid;
            item.id = item.assetid;
            delete item.rollback_new_assetid;
          }

          if (item.rollback_new_contextid) {
            item.contextid = item.rollback_new_contextid;
            delete item.rollback_new_contextid;
          }

          delete item.new_assetid;
          delete item.new_contextid;

          // Add item using new assetid and contextid
          this.addItems(gainedItems, sender, [item]);
        } else if (item.new_assetid || item.new_contextid) {
          // Item is moved from sender to receiver

          // Delete item by old assetid from the sender
          this.addAssetIds(lostItems, sender, item.appid, item.contextid, [
            item.assetid,
          ]);

          if (item.new_assetid) {
            item.assetid = item.new_assetid;
            item.id = item.assetid;
            delete item.new_assetid;
          }

          if (item.new_contextid) {
            item.contextid = item.new_contextid;
            delete item.new_contextid;
          }

          // Add item using new assetid and contextid
          this.addItems(gainedItems, receiver, [item]);
        }
      });
    };

    // We are the owner of the received items, and the partner is the owner of the sent items
    addItems(ourSteamID, theirSteamID, receivedItems);
    addItems(theirSteamID, ourSteamID, sentItems);

    // The offer does not say when a rollback or the end of escrow moved the items
    const tradedAt =
      isRollback || event.data.offer.escrowEndsAt
        ? Math.floor(Date.now() / 1000)
        : event.data.offer.updatedAt;

    return this.updateInventories(
      lostItems,
      gainedItems,
      InventoryChangedEventReason.ExchangeDetails,
      tradedAt,
    );
  }

  private async updateInventory(
    identifier: string,
    lost: string[],
    received: Item[],
    reason: InventoryChangedEventReason,
    tradedAt: number,
  ) {
    const parts = unpack(
      Buffer.from(identifier, 'base64'),
    ) as InventoryIdentifier;

    const key = this.getKeyFromObject(parts);

    return this.locker.using([key], LockDuration.SHORT, async (signal) => {
      const assetids = [...lost, ...received.map((item) => item.assetid)];
      const [[timestamp, error, ...items], lostBefore] = await Promise.all([
        this.redis.hmgetBuffer(
          key,
          'timestamp',
          'error',
          ...assetids.map((assetid) => 'item:' + assetid),
        ),
        this.getLostAssetIds(parts),
      ]);

      if (signal.aborted) {
        throw signal.error;
      }

      const cached = new Map(assetids.map((assetid, i) => [assetid, items[i]]));
      const allLost = new Set([...lostBefore, ...lost]);
      const notLost = received.filter((item) => !allLost.has(item.assetid));

      const multi = this.redis.multi();

      // Save the events even if there is no inventory, because it may be loading
      const now = Math.floor(Date.now() / 1000);
      this.saveEvents(
        multi,
        this.getLostKey(parts),
        lost.map((assetid) => [now, assetid]),
      );
      this.saveEvents(
        multi,
        this.getGainedKey(parts),
        notLost.map((item) => [tradedAt, pack(item)]),
      );

      // Can't update inventory if one does not exist
      if (timestamp) {
        // An inventory that was loaded after the trade already has the items
        const gained =
          tradedAt < Number(timestamp) - TRADE_TIME_MARGIN ? [] : notLost;

        if (gained.length > 0 && error) {
          // The next request loads the inventory instead of getting the old error
          multi.del(key);
        } else if (gained.length > 0) {
          multi.hmset(
            key,
            ...gained.flatMap((item) => ['item:' + item.assetid, pack(item)]),
          );
        }

        if (lost.length > 0) {
          multi.hdel(key, ...lost.map((assetid) => 'item:' + assetid));
        }

        const newlyLost = lost.flatMap((assetid) => {
          const item = cached.get(assetid);
          return item ? [unpack(item) as Item] : [];
        });
        const newlyGained = gained.filter((item) => !cached.get(item.assetid));

        if (newlyLost.length > 0 || newlyGained.length > 0) {
          this.relayService.publishEvent<InventoryChangedEvent>(
            multi,
            INVENTORY_CHANGED_EVENT,
            {
              steamid64: parts.steamid64,
              appid: parts.appid,
              contextid: parts.contextid,
              gained: newlyGained,
              lost: newlyLost,
              reason,
            },
            new SteamID(parts.steamid64),
          );
        }
      }

      await multi.exec();
    });
  }

  private async updateInventories(
    lost: Record<string, string[]>,
    gained: Record<string, Item[]>,
    reason: InventoryChangedEventReason,
    tradedAt = 0,
  ) {
    const inventories = new Set<string>();
    for (const key in lost) inventories.add(key);
    for (const key in gained) inventories.add(key);

    const promises: Promise<void>[] = [];

    inventories.forEach((inventory) => {
      promises.push(
        this.updateInventory(
          inventory,
          lost[inventory] ?? [],
          gained[inventory] ?? [],
          reason,
          tradedAt,
        ),
      );
    });

    await Promise.all(promises);
  }

  private async handleOfferChanged(event: TradeChangedEvent): Promise<void> {
    if (
      event.data.offer.state !== SteamUser.ETradeOfferState.Accepted &&
      event.data.offer.state !== SteamUser.ETradeOfferState.InEscrow
    ) {
      return;
    }

    const ourSteamID = new SteamID(event.metadata.steamid64 as string);
    const theirSteamID = new SteamID(event.data.offer.partner);

    // Create an object of inventory keys which each contains an array of items to delete
    const lostItems: Record<string, string[]> = {};

    // Add items to the object
    event.data.offer.itemsToGive.forEach((item) => {
      this.addAssetIds(lostItems, ourSteamID, item.appid, item.contextid, [
        item.assetid,
      ]);
    });

    event.data.offer.itemsToReceive.forEach((item) => {
      this.addAssetIds(lostItems, theirSteamID, item.appid, item.contextid, [
        item.assetid,
      ]);
    });

    return this.updateInventories(
      lostItems,
      {},
      InventoryChangedEventReason.Trade,
    );
  }

  private async handleItemLost(event: TF2LostEvent): Promise<void> {
    const lostItems: Record<string, string[]> = {};

    this.addAssetIds(
      lostItems,
      new SteamID(event.metadata.steamid64 as string),
      440,
      '2',
      [event.data.id],
    );

    return this.updateInventories(
      lostItems,
      {},
      InventoryChangedEventReason.TF2,
    );
  }

  private getKey(steamid64: string, appid: number, contextid: string) {
    return `inventory:${steamid64}:${appid}:${contextid}`;
  }

  private getLostKey(data: InventoryIdentifier) {
    return `inventory-lost:${data.steamid64}:${data.appid}:${data.contextid}`;
  }

  private getGainedKey(data: InventoryIdentifier) {
    return `inventory-gained:${data.steamid64}:${data.appid}:${data.contextid}`;
  }

  private getKeyFromObject(data: InventoryIdentifier) {
    const { steamid64, appid, contextid } = data;
    return this.getKey(steamid64, appid, contextid);
  }

  private getJobId(steamid: SteamID, appid: number, contextid: string) {
    return `${steamid.getSteamID64()}_${appid}_${contextid}`;
  }
}
