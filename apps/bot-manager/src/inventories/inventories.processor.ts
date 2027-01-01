import { Processor } from '@nestjs/bullmq';
import { InventoriesService } from './inventories.service';
import { InventoryCacheService } from './inventory-cache.service';
import { BotSelectorService } from '../heartbeats/bot-selector.service';
import SteamID from 'steamid';
import {
  Bot,
  INVENTORY_ERROR_EVENT,
  INVENTORY_FAILED_EVENT,
  InventoryErrorEvent,
  InventoryFailedEvent,
} from '@tf2-automatic/bot-manager-data';
import { NestEventsService } from '@tf2-automatic/nestjs-events';
import {
  CustomJob,
  CustomWorkerHost,
  DelaysOfflineBotJobs,
  CustomUnrecoverableError,
  bullWorkerSettings,
  errorToEvent,
} from '@tf2-automatic/queue';
import { isAxiosError } from 'axios';
import { ClsService } from 'nestjs-cls';
import { InventoryJobData } from './inventories.types';

@DelaysOfflineBotJobs()
@Processor('inventories', {
  settings: bullWorkerSettings,
  limiter: {
    max: 1,
    duration: 1000,
  },
})
export class InventoriesProcessor extends CustomWorkerHost<InventoryJobData> {
  // Longer than other jobs, because a rate limit on inventories can last for minutes
  protected override readonly defaultMaxTime = 5 * 60 * 1000;

  constructor(
    private readonly inventoriesService: InventoriesService,
    private readonly inventoryCacheService: InventoryCacheService,
    private readonly botSelector: BotSelectorService,
    private readonly eventsService: NestEventsService,
    private readonly cls: ClsService,
  ) {
    super(cls);
  }

  async preErrorHandler(
    job: CustomJob<InventoryJobData>,
    err: unknown,
  ): Promise<void> {
    return this.botSelector.handleError(job, err);
  }

  async onJobFailed(
    job: CustomJob<InventoryJobData>,
    err: unknown,
  ): Promise<void> {
    const { unrecoverable, error, response } = errorToEvent(err);

    const data: (InventoryErrorEvent | InventoryFailedEvent)['data'] = {
      job: job.data.options,
      error,
      response,
    };

    await this.eventsService.publish(
      unrecoverable ? INVENTORY_ERROR_EVENT : INVENTORY_FAILED_EVENT,
      data,
      new SteamID(job.data.options.steamid64),
    );

    if (err instanceof CustomUnrecoverableError) {
      await this.inventoryCacheService.saveInventory(
        new SteamID(job.data.options.steamid64),
        job.data.options.appid,
        job.data.options.contextid,
        {
          timestamp: this.cls.get('timestamp'),
          error: err.response,
          result: null,
          bot: this.cls.get('bot')?.steamid64,
          ttl: job.data.options.ttl,
        },
      );
    }
  }

  async processJob(job: CustomJob<InventoryJobData>) {
    const bot = await this.botSelector.selectBot(job);

    this.logger.debug(`Bot ${bot.steamid64} selected`);

    try {
      return await this.handleJob(job, bot);
    } catch (err) {
      const isPrivate = isAxiosError(err) && err.response?.status === 401;
      if (!isPrivate || job.data.bot) {
        throw err;
      }

      // The inventory may be visible to friends only
      const friend = await this.botSelector.selectFriendBot(
        job,
        new SteamID(job.data.options.steamid64),
        bot,
      );
      if (friend === null) {
        throw err;
      }

      this.logger.debug(
        `Inventory is private, trying friend bot ${friend.steamid64}`,
      );

      return this.handleJob(job, friend);
    }
  }

  private async handleJob(
    job: CustomJob<InventoryJobData>,
    bot: Bot,
  ): Promise<void> {
    const steamid = new SteamID(job.data.options.steamid64);

    const inventory = await this.botSelector.request(job, bot, () =>
      this.inventoriesService.getInventoryFromBot(
        bot,
        steamid,
        job.data.options.appid,
        job.data.options.contextid,
      ),
    );

    await this.inventoryCacheService.saveInventory(
      steamid,
      job.data.options.appid,
      job.data.options.contextid,
      {
        timestamp: this.cls.get('timestamp'),
        error: null,
        result: inventory,
        bot: bot.steamid64,
        ttl: job.data.options.ttl,
      },
    );
  }
}
