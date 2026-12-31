import { HttpException, HttpStatus } from '@nestjs/common';
import { calculateBackoff } from '@tf2-automatic/utils';
import { RateLimitException } from './exceptions/rate-limit.exception';

// First backoff after a 429 from Steam
const RATE_LIMIT_BACKOFF_MS = 30000;

// Remembers how long to stop after a 429 from Steam. Use one instance for each limit
export class RateLimit {
  private failures = 0;
  // Only a request that Steam answers resets it, because other errors do not show that the limit ended
  private rateLimits = 0;
  private limitedUntil = 0;

  constructor(
    private readonly message: string,
    private readonly maxBackoffMs = 60000,
  ) {}

  // Failures in a row, including those that are not a 429
  getFailures(): number {
    return this.failures;
  }

  throwIfLimited(): void {
    const remaining = this.limitedUntil - Date.now();
    if (remaining > 0) {
      throw new RateLimitException(this.message, remaining);
    }
  }

  succeeded(): void {
    this.failures = 0;
    this.rateLimits = 0;
  }

  // Starts the wait if the error is a 429, and returns the error to throw
  failed(err: unknown): unknown {
    const rateLimited =
      err instanceof HttpException &&
      err.getStatus() === HttpStatus.TOO_MANY_REQUESTS;

    if (!rateLimited) {
      this.failures++;
      return err;
    }

    // Requests that were sent at the same time must not make the wait longer
    if (this.limitedUntil <= Date.now()) {
      this.failures++;
      this.limitedUntil =
        Date.now() +
        calculateBackoff(
          ++this.rateLimits,
          'exponential',
          RATE_LIMIT_BACKOFF_MS,
          this.maxBackoffMs,
        );
    }

    return new RateLimitException(err.message, this.limitedUntil - Date.now());
  }
}
