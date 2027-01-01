import { isAxiosError } from 'axios';
import type { Redis } from 'ioredis';

// Seconds to wait after the first 429, and after the next ones in a row
const FIRST_WAIT = 30;
const NEXT_WAIT = 60;
// Seconds until an old 429 no longer counts
const COUNT_EXPIRE = 600;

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
    await this.redis.expire(this.getCountKey(key), COUNT_EXPIRE);

    const wait = count === 1 ? FIRST_WAIT : NEXT_WAIT;
    // The response can ask for a longer wait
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
