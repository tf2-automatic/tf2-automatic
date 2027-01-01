import { RedisService } from '@liaoliaots/nestjs-redis';
import { Injectable } from '@nestjs/common';
import { Bot } from '@tf2-automatic/bot-manager-data';
import {
  botAttemptErrorHandler,
  BotsAttemptedState,
  CustomJob,
  DelayJobError,
  getGroup,
  JobData,
  RateLimits,
  selectBot,
} from '@tf2-automatic/queue';
import { ClsService } from 'nestjs-cls';
import SteamID from 'steamid';
import { HeartbeatsService } from './heartbeats.service';

type BotJob = CustomJob<JobData<unknown, BotsAttemptedState>>;

// Selects bots for jobs, and remembers when they were used and which are rate limited for which kind of job
@Injectable()
export class BotSelectorService {
  private readonly redis = this.redisService.getOrThrow();
  private readonly rateLimits = new RateLimits(this.redis);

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
        this.rateLimits.getRemaining(this.getRateLimitKey(job, bot)),
      ),
    );

    const available = bots.filter((_, i) => remaining[i] === 0);
    if (bots.length > 0 && available.length === 0) {
      throw new DelayJobError(
        'All bots are rate limited',
        Math.min(...remaining),
      );
    }

    const lastUsed = await this.redis.hgetall(this.getLastUsedKey(job));
    const bot = selectBot(job, available, lastUsed);

    // Saved before the bot is used, so that a bot that fails also has to wait for its turn
    await this.redis.hset(this.getLastUsedKey(job), bot.steamid64, Date.now());
    this.cls.set('rateLimitKey', this.getRateLimitKey(job, bot));

    return bot;
  }

  // Call this when the selected bot loaded what the job asked for
  async handleSuccess(): Promise<void> {
    await this.rateLimits.reset(this.cls.get('rateLimitKey'));
  }

  async handleError(job: BotJob, err: unknown): Promise<void> {
    await botAttemptErrorHandler(this.cls, err, job);
    await this.rateLimits.saveFromError(this.cls.get('rateLimitKey'), err);
  }

  private getLastUsedKey(job: BotJob): string {
    return `bot-last-used:${job.queueName}:${job.data.type}`;
  }

  private getRateLimitKey(job: BotJob, bot: Bot): string {
    return `${job.queueName}:${job.data.type}:${getGroup(bot)}`;
  }
}
