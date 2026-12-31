import { RedisService } from '@liaoliaots/nestjs-redis';
import { Injectable } from '@nestjs/common';
import { Bot } from '@tf2-automatic/bot-manager-data';
import {
  botAttemptErrorHandler,
  BotsAttemptedState,
  CustomJob,
  DelayJobError,
  JobData,
  RateLimits,
  selectBot,
} from '@tf2-automatic/queue';
import { ClsService } from 'nestjs-cls';
import SteamID from 'steamid';
import { HeartbeatsService } from './heartbeats.service';

type BotJob = CustomJob<JobData<unknown, BotsAttemptedState>>;

// Selects bots for jobs, and remembers which bots are rate limited for which kind of job
@Injectable()
export class BotSelectorService {
  private readonly rateLimits = new RateLimits(this.redisService.getOrThrow());

  constructor(
    private readonly redisService: RedisService,
    private readonly heartbeatsService: HeartbeatsService,
    private readonly cls: ClsService,
  ) {}

  async selectBot(job: BotJob): Promise<Bot> {
    const bots = job.data.bot
      ? [await this.heartbeatsService.getBot(new SteamID(job.data.bot))]
      : await this.heartbeatsService.getRunningBots();

    return this.selectAvailableBot(job, bots);
  }

  // Returns null if no bot is a friend of the user, or if the bot that was tried is one
  async selectFriendBot(
    job: BotJob,
    steamid: SteamID,
    tried: Bot,
  ): Promise<Bot | null> {
    const bots = await this.heartbeatsService.getFriendBots(steamid);
    if (
      bots.length === 0 ||
      bots.some((bot) => bot.steamid64 === tried.steamid64)
    ) {
      return null;
    }

    return this.selectAvailableBot(job, bots);
  }

  private async selectAvailableBot(job: BotJob, bots: Bot[]): Promise<Bot> {
    const remaining = await Promise.all(
      bots.map((bot) =>
        this.rateLimits.getRemaining(this.getKey(job, bot.steamid64)),
      ),
    );

    const available = bots.filter((_, i) => remaining[i] === 0);
    if (bots.length > 0 && available.length === 0) {
      throw new DelayJobError(
        'All bots are rate limited',
        Math.min(...remaining),
      );
    }

    return selectBot(job, available);
  }

  async handleError(job: BotJob, err: unknown): Promise<void> {
    await botAttemptErrorHandler(this.cls, err, job);
    await this.rateLimits.saveFromError(
      this.getKey(job, this.cls.get('bot')),
      err,
    );
  }

  private getKey(job: BotJob, steamid64: string): string {
    return `${job.queueName}:${job.data.type}:${steamid64}`;
  }
}
