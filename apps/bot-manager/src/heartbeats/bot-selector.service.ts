import { RedisService } from '@liaoliaots/nestjs-redis';
import { Injectable, Logger } from '@nestjs/common';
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
import { isAxiosError } from 'axios';
import { ClsService } from 'nestjs-cls';
import SteamID from 'steamid';
import { Config } from '../common/config/configuration';
import { HeartbeatsService } from './heartbeats.service';

type BotJob = CustomJob<JobData<unknown, BotsAttemptedState>>;

// Selects bots for jobs. Turns and rate limits are saved for each kind of job
@Injectable()
export class BotSelectorService {
  private readonly logger = new Logger(BotSelectorService.name);
  private readonly redis = this.redisService.getOrThrow();
  private readonly rateLimits = new RateLimits(this.redis);

  constructor(
    private readonly redisService: RedisService,
    private readonly heartbeatsService: HeartbeatsService,
    private readonly cls: ClsService,
    private readonly configService: ConfigService<Config>,
  ) {}

  // Selects the preferred bot if it is running, also if the job has to wait for its rate limit
  async selectBot(job: BotJob, preferred?: string): Promise<Bot> {
    const bots = job.data.bot
      ? [await this.heartbeatsService.getBot(new SteamID(job.data.bot))]
      : await this.heartbeatsService.getRunningBots();

    const same = bots.filter((bot) => bot.steamid64 === preferred);
    return this.selectAvailableBot(job, same.length > 0 ? same : bots);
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
      throw new DelayJobError(
        'All bots are rate limited',
        Math.min(...remaining),
      );
    }

    const lastUsed = await this.redis.hgetall(this.getLastUsedKey(job));
    const bot = selectBot(job, available, lastUsed);

    // Saved before the bot is used, so that a bot that fails also has to wait for its turn
    await this.redis.hset(this.getLastUsedKey(job), bot.steamid64, Date.now());
    this.cls.set('bot', bot);

    return bot;
  }

  // Sends a request to the bot, and resets the rate limit of its group if Steam answered
  async request<T>(job: BotJob, bot: Bot, send: () => Promise<T>): Promise<T> {
    let answered = false;
    try {
      const result = await send();
      answered = true;
      return result;
    } catch (err) {
      // Steam also answered if an inventory is private
      answered = isAxiosError(err) && err.response?.status === 401;
      throw err;
    } finally {
      if (answered) {
        await this.rateLimits
          .resetAttempts(this.getGroupKey(job, bot))
          .catch((err) => {
            // Only log it, or the job fails although Steam answered
            this.logger.warn(`Failed to reset the rate limit: ${err.message}`);
          });
      }
    }
  }

  async handleError(job: BotJob, err: unknown): Promise<void> {
    await botAttemptErrorHandler(this.cls, err, job);

    // Not set if the job failed before a bot was selected
    const bot: Bot | undefined = this.cls.get('bot');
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
