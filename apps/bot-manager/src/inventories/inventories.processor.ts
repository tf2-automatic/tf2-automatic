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
  DelayJobError,
  bullWorkerSettings,
  errorToEvent,
} from '@tf2-automatic/queue';
import { isAxiosError } from 'axios';
import { ClsService } from 'nestjs-cls';
import { InventoryJobData, InventoryProgress } from './inventories.types';

const TIME_PER_PAGE = 60 * 1000;
const MAX_BOT_ATTEMPTS = 3;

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
    await this.botSelector.handleError(job, err);

    const bot: Bot | undefined = this.cls.get('bot');
    const attempts = job.data.state.botsAttempted?.[bot?.steamid64 ?? ''] ?? 0;
    const rateLimited = isAxiosError(err) && err.response?.status === 429;
    if (attempts >= MAX_BOT_ATTEMPTS && !rateLimited) {
      // The bot keeps failing, so let another bot start from the first page
      await this.inventoryCacheService.deletePages(job.data.options);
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

  // A large inventory needs more time, because other jobs run between its pages
  protected override async getMaxTime(
    job: CustomJob<InventoryJobData>,
  ): Promise<number> {
    const maxTime = await super.getMaxTime(job);
    if (job.data.retry?.maxTime !== undefined) {
      return maxTime;
    }

    const progress = await this.getProgress(job);
    return maxTime + (progress?.pages ?? 0) * TIME_PER_PAGE;
  }

  async processJob(job: CustomJob<InventoryJobData>) {
    const progress = await this.getProgress(job);
    const bot = await this.botSelector.selectBot(job, progress?.bot);

    this.logger.debug(`Bot ${bot.steamid64} selected`);

    try {
      // Another bot may not see the same inventory, so it starts from the first page
      return await this.loadPage(
        job,
        bot,
        progress?.bot === bot.steamid64 ? progress : null,
      );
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

      return this.loadPage(job, friend, null);
    }
  }

  // Saves the inventory after the last page. Otherwise, the job waits in line again for the next page
  private async loadPage(
    job: CustomJob<InventoryJobData>,
    bot: Bot,
    progress: InventoryProgress | null,
  ): Promise<void> {
    const { steamid64, appid, contextid, ttl } = job.data.options;
    const identifier = { steamid64, appid, contextid };

    const page = await this.botSelector
      .request(job, bot, () =>
        this.inventoriesService.getInventoryPageFromBot(
          bot,
          identifier,
          progress?.cursor,
        ),
      )
      .catch(async (err) => {
        if (isAxiosError(err) && err.response?.status === 410) {
          await this.inventoryCacheService.deletePages(identifier);
          throw new DelayJobError('Steam did not accept the cursor', 0);
        }
        throw err;
      });

    const earlierPages = progress?.pages ?? 0;
    const timestamp: number = progress?.timestamp ?? this.cls.get('timestamp');

    if (page.cursor !== null) {
      const pages = earlierPages + 1;
      await this.inventoryCacheService.savePage(
        identifier,
        {
          job: job.timestamp,
          timestamp,
          bot: bot.steamid64,
          cursor: page.cursor,
          pages,
        },
        page.items,
      );
      throw new DelayJobError(`Loaded page ${pages}`, 0);
    }

    const earlierItems =
      earlierPages > 0
        ? await this.inventoryCacheService.getPages(identifier, earlierPages)
        : [];

    await this.inventoryCacheService.saveInventory(
      new SteamID(steamid64),
      appid,
      contextid,
      {
        timestamp,
        error: null,
        result: [...earlierItems, ...page.items],
        bot: bot.steamid64,
        ttl,
      },
    );
  }

  private getProgress(
    job: CustomJob<InventoryJobData>,
  ): Promise<InventoryProgress | null> {
    return this.inventoryCacheService.getProgress(
      job.data.options,
      job.timestamp,
    );
  }
}
