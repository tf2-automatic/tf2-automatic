import { isAxiosError } from 'axios';
import type { Redis } from 'ioredis';

// Remembers rate limits in Redis. The key says what is limited, for example an endpoint of a service
export class RateLimits {
  constructor(private readonly redis: Redis) {}

  // Saves the limit if the error is a 429 response with a Retry-After header in seconds
  async saveFromError(key: string, err: unknown): Promise<void> {
    if (!isAxiosError(err) || err.response?.status !== 429) {
      return;
    }

    const retryAfter = Number(err.response.headers['retry-after']);
    if (Number.isInteger(retryAfter) && retryAfter > 0) {
      await this.redis.set(this.getKey(key), 1, 'EX', retryAfter);
    }
  }

  // Milliseconds until the limit ends, or 0 if there is no limit
  async getRemaining(key: string): Promise<number> {
    return Math.max(await this.redis.pttl(this.getKey(key)), 0);
  }

  private getKey(key: string): string {
    return `rate-limit:${key}`;
  }
}
