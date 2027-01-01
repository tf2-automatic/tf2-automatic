import { isAxiosError } from 'axios';
import type { Redis } from 'ioredis';
import { calculateBackoff } from '@tf2-automatic/utils';

// Wait after the first 429. It doubles for each 429 in a row, up to the maximum
const FIRST_WAIT_MS = 30000;
const MAX_WAIT_MS = 60000;

// Remembers rate limits in Redis. The key says what is limited, for example an endpoint of a service
export class RateLimits {
  constructor(private readonly redis: Redis) {}

  // Saves the limit if the error is a 429 response with a Retry-After header in seconds
  async saveFromError(key: string, err: unknown): Promise<void> {
    if (!isAxiosError(err) || err.response?.status !== 429) {
      return;
    }

    const retryAfter = Number(err.response.headers['retry-after']);
    if (!Number.isInteger(retryAfter) || retryAfter <= 0) {
      return;
    }

    const count = await this.redis.incr(this.getCountKey(key));
    const wait =
      calculateBackoff(count, 'exponential', FIRST_WAIT_MS, MAX_WAIT_MS, 0) /
      1000;

    // The header can be longer, because whoever sent it can have a limit that we do not know about
    await this.redis.set(this.getKey(key), 1, 'EX', Math.max(wait, retryAfter));
  }

  // The next 429 is the first in a row again
  async reset(key: string): Promise<void> {
    await this.redis.del(this.getCountKey(key));
  }

  // Milliseconds until the limit ends, or 0 if there is no limit
  async getRemaining(key: string): Promise<number> {
    return Math.max(await this.redis.pttl(this.getKey(key)), 0);
  }

  private getKey(key: string): string {
    return `rate-limit:${key}`;
  }

  private getCountKey(key: string): string {
    return `rate-limit-count:${key}`;
  }
}
