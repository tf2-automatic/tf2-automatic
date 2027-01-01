import { RedisService } from '@liaoliaots/nestjs-redis';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
import { Config } from '../common/config/configuration';
import { HeartbeatsService } from './heartbeats.service';

type BotJob = CustomJob<JobData<unknown, BotsAttemptedState>>;

// Selects bots for jobs. Turns and rate limits are saved for each kind of job
@Injectable()
export class BotSelectorService {
  private readonly redis = this.redisService.getOrThrow();
  private readonly rateLimits = new RateLimits(this.redis);

  constructor(
    private readonly redisService: RedisService,
    private readonly heartbeatsService: HeartbeatsService,
    private readonly cls: ClsService,
    private readonly configService: ConfigService<Config>,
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
      bots.map(async (bot) =>
        Math.max(
          await this.rateLimits.getRemaining(this.getGroupKey(job, bot)),
          await this.rateLimits.getRemaining(this.getBotKey(job, bot)),
        ),
      ),
    );

    const available = bots.filter((_, i) => remaining[i] === 0);
    if (bots.length > 0 && available.length === 0) {
      const jitter = this.configService.getOrThrow<number>('rateLimitJitter');
      // Wait longer than the group, so that the jobs do not all run at the same time
      throw new DelayJobError(
        'All bots are rate limited',
        Math.ceil(Math.min(...remaining) * (1 + jitter * Math.random())),
      );
    }

    const lastUsed = await this.redis.hgetall(this.getLastUsedKey(job));
    const bot = selectBot(job, available, lastUsed);

    // Saved before the bot is used, so that a bot that fails also has to wait for its turn
    await this.redis.hset(this.getLastUsedKey(job), bot.steamid64, Date.now());
    this.cls.set('selectedBot', bot);

    return bot;
  }

  async handleSuccess(job: BotJob, bot: Bot): Promise<void> {
    await this.rateLimits.resetAttempts(this.getGroupKey(job, bot));
  }

  async handleError(job: BotJob, err: unknown): Promise<void> {
    await botAttemptErrorHandler(this.cls, err, job);

    // Not set if the job failed before a bot was selected
    const bot: Bot | undefined = this.cls.get('selectedBot');
    if (bot !== undefined) {
      const rateLimits =
        this.configService.getOrThrow<Config['rateLimits']>('rateLimits');
      const { backoff, maxBackoff } = rateLimits[job.queueName];
      await this.rateLimits.saveFromError(
        this.getGroupKey(job, bot),
        this.getBotKey(job, bot),
        err,
        backoff,
        maxBackoff,
      );
    }
  }

  private getLastUsedKey(job: BotJob): string {
    return `bot-last-used:${job.queueName}:${job.data.type}`;
  }

  private getGroupKey(job: BotJob, bot: Bot): string {
    return `${job.queueName}:${job.data.type}:group:${getGroup(bot)}`;
  }

  private getBotKey(job: BotJob, bot: Bot): string {
    return `${job.queueName}:${job.data.type}:bot:${bot.steamid64}`;
  }
}
