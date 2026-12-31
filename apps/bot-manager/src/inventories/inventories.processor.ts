import { Processor } from '@nestjs/bullmq';
import { InventoriesService } from './inventories.service';
import { HeartbeatsService } from '../heartbeats/heartbeats.service';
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
  DelayJobError,
  DelaysOfflineBotJobs,
  CustomUnrecoverableError,
  bullWorkerSettings,
  selectBot,
  botAttemptErrorHandler,
  errorToEvent,
} from '@tf2-automatic/queue';
import { ClsService } from 'nestjs-cls';
import { isAxiosError } from 'axios';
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
  constructor(
    private readonly inventoriesService: InventoriesService,
    private readonly heartbeatsService: HeartbeatsService,
    private readonly eventsService: NestEventsService,
    private readonly cls: ClsService,
  ) {
    super(cls);
  }

  async preErrorHandler(
    job: CustomJob<InventoryJobData>,
    err: unknown,
  ): Promise<void> {
    await botAttemptErrorHandler(this.cls, err, job);

    if (isAxiosError(err) && err.response?.status === 429) {
      const retryAfter = Number(err.response.headers['retry-after']);
      if (Number.isInteger(retryAfter) && retryAfter > 0) {
        await this.inventoriesService.saveRateLimit(
          this.cls.get('bot'),
          retryAfter,
        );
      }
    }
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
      await this.inventoriesService.saveInventory(
        new SteamID(job.data.options.steamid64),
        job.data.options.appid,
        job.data.options.contextid,
        {
          timestamp: this.cls.get('timestamp'),
          error: err.response,
          result: null,
          bot: this.cls.get('bot'),
          ttl: job.data.options.ttl,
        },
      );
    }
  }

  async processJob(job: CustomJob<InventoryJobData>) {
    const bot = await this.selectBot(job);

    this.logger.debug(`Bot ${bot.steamid64} selected`);

    this.cls.set('bot', bot.steamid64);

    return this.handleJob(job, bot);
  }

  private async selectBot(job: CustomJob<InventoryJobData>): Promise<Bot> {
    const bots = job.data.bot
      ? [await this.heartbeatsService.getBot(new SteamID(job.data.bot))]
      : await this.heartbeatsService.getRunningBots();

    const rateLimits = await Promise.all(
      bots.map((bot) => this.inventoriesService.getRateLimit(bot.steamid64)),
    );

    const available = bots.filter((_, i) => rateLimits[i] === 0);
    if (bots.length > 0 && available.length === 0) {
      throw new DelayJobError(
        'All bots are rate limited',
        Math.min(...rateLimits),
      );
    }

    return selectBot(job, available);
  }

  private async handleJob(
    job: CustomJob<InventoryJobData>,
    bot: Bot,
  ): Promise<void> {
    const steamid = new SteamID(job.data.options.steamid64);

    const inventory = await this.inventoriesService.getInventoryFromBot(
      bot,
      steamid,
      job.data.options.appid,
      job.data.options.contextid,
    );

    await this.inventoriesService.saveInventory(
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
