import { isAxiosError } from 'axios';
import type { Redis } from 'ioredis';
import { calculateBackoff } from '@tf2-automatic/utils';

// Remembers rate limits in Redis. The key says what is limited, for example an endpoint of a service
export class RateLimits {
  constructor(private readonly redis: Redis) {}

  // After a 429, the group backs off and the bot waits as long as its Retry-After header says
  async saveFromError(
    groupKey: string,
    botKey: string,
    err: unknown,
    backoff: number,
    maxBackoff: number,
  ): Promise<void> {
    if (!isAxiosError(err) || err.response?.status !== 429) {
      return;
    }

    const retryAfter = Number(err.response.headers['retry-after']);
    if (!Number.isInteger(retryAfter) || retryAfter <= 0) {
      return;
    }

    const attempts = await this.redis.incr(this.getAttemptsKey(groupKey));
    // No jitter, because the jobs add their own when they wait for the group
    const wait = Math.ceil(
      calculateBackoff(attempts, 'exponential', backoff, maxBackoff, 0) / 1000,
    );

    await this.redis.set(this.getKey(groupKey), 1, 'EX', wait);
    await this.redis.set(this.getKey(botKey), 1, 'EX', retryAfter);
  }

  async resetAttempts(groupKey: string): Promise<void> {
    await this.redis.del(this.getAttemptsKey(groupKey));
  }

  // Milliseconds until the limit ends, or 0 if there is no limit
  async getRemaining(key: string): Promise<number> {
    return Math.max(await this.redis.pttl(this.getKey(key)), 0);
  }

  private getKey(key: string): string {
    return `rate-limit:${key}`;
  }

  private getAttemptsKey(key: string): string {
    return `rate-limit-attempts:${key}`;
  }
}
