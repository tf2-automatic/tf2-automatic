import { HttpService } from '@nestjs/axios';
import {
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import {
  BOT_EXCHANGE_NAME,
  ExchangeDetailsItem,
  Inventory,
  INVENTORY_FULL_PATH,
  INVENTORY_PAGE_FULL_PATH,
  InventoryPage,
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
  InventoryResponse,
  InventoryChangedEventReason,
} from '@tf2-automatic/bot-manager-data';
import { isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';
import SteamUser from 'steam-user';
import SteamID from 'steamid';
import { NestEventsService } from '@tf2-automatic/nestjs-events';
import { EnqueueInventoryDto } from '@tf2-automatic/dto';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { CustomJob, QueueManagerWithEvents } from '@tf2-automatic/queue';
import { InventoryIdentifier, InventoryJobData } from './inventories.types';
import {
  INVENTORY_EXPIRE_TIME,
  InventoryCacheService,
} from './inventory-cache.service';
import { getBotUrl } from '../heartbeats/heartbeats.utils';

// Milliseconds that a request waits for an inventory, also if it is loaded twice
const FETCH_TIMEOUT = 10 * 1000;

@Injectable()
export class InventoriesService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly queueManager: QueueManagerWithEvents<
    InventoryJobData['options'],
    InventoryJobData
  >;

  constructor(
    private readonly httpService: HttpService,
    private readonly eventsService: NestEventsService,
    @InjectQueue('inventories')
    queue: Queue<CustomJob<InventoryJobData>>,
    private readonly inventoryCacheService: InventoryCacheService,
    cls: ClsService,
  ) {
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

  async getInventoryPageFromBot(
    bot: Bot,
    { steamid64, appid, contextid }: InventoryIdentifier,
    cursor?: string,
  ): Promise<InventoryPage> {
    const get = <T>(path: string, params: object) =>
      firstValueFrom(
        this.httpService.get<T>(
          `${getBotUrl(bot)}${path}`
            .replace(':steamid', steamid64)
            .replace(':appid', appid.toString())
            .replace(':contextid', contextid),
          { params },
        ),
      ).then((response) => response.data);

    try {
      return await get<InventoryPage>(INVENTORY_PAGE_FULL_PATH, { cursor });
    } catch (err) {
      if (!isAxiosError(err) || err.response?.status !== 404) {
        throw err;
      }

      // Older bots can only load the whole inventory
      const items = await get<Inventory>(INVENTORY_FULL_PATH, {
        tradableOnly: false,
      });
      return { items, cursor: null, total: items.length };
    }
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
        const inventory = await this.inventoryCacheService.getInventory(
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

    const requestedAt = Date.now();

    const load = async () => {
      // If the inventory is already in the queue, then this returns the existing job
      const job = await this.addJob(steamid, appid, contextid, { ttl });

      // At least 1, because 0 means no limit
      const timeLeft = Math.max(requestedAt + FETCH_TIMEOUT - Date.now(), 1);
      await this.queueManager.waitUntilFinished(job, timeLeft);

      return this.inventoryCacheService.getInventory(
        steamid,
        appid,
        contextid,
        tradableOnly,
      );
    };

    const inventory = await load();

    // The existing job may have loaded its first page before this request
    if (!useCache && inventory.timestamp < Math.floor(requestedAt / 1000)) {
      return load();
    }

    return inventory;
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
      const key = JSON.stringify({
        steamid64: steamid.getSteamID64(),
        appid: appid,
        contextid: contextid,
      } satisfies InventoryIdentifier);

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
      const key = JSON.stringify({
        steamid64: steamid.getSteamID64(),
        appid: cur.appid,
        contextid: cur.contextid,
      } satisfies InventoryIdentifier);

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

    return this.updateInventories(
      lostItems,
      gainedItems,
      InventoryChangedEventReason.ExchangeDetails,
    );
  }

  private async updateInventories(
    lost: Record<string, string[]>,
    gained: Record<string, Item[]>,
    reason: InventoryChangedEventReason,
  ) {
    const inventories = new Set<string>();
    for (const key in lost) inventories.add(key);
    for (const key in gained) inventories.add(key);

    const promises: Promise<void>[] = [];

    inventories.forEach((inventory) => {
      promises.push(
        this.inventoryCacheService.updateInventory(
          JSON.parse(inventory) as InventoryIdentifier,
          lost[inventory] ?? [],
          gained[inventory] ?? [],
          reason,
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

  private getJobId(steamid: SteamID, appid: number, contextid: string) {
    return `${steamid.getSteamID64()}_${appid}_${contextid}`;
  }
}
