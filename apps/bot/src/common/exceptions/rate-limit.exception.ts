import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Response } from 'express';

export class RateLimitException extends HttpException {
  // In seconds, like the Retry-After header
  readonly retryAfter: number;

  constructor(message: string, retryAfterMs: number) {
    super(
      HttpException.createBody(
        message,
        'RateLimitException',
        HttpStatus.TOO_MANY_REQUESTS,
      ),
      HttpStatus.TOO_MANY_REQUESTS,
    );

    this.retryAfter = Math.ceil(retryAfterMs / 1000);
  }
}

@Catch(RateLimitException)
export class RateLimitExceptionFilter extends BaseExceptionFilter {
  catch(exception: RateLimitException, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse<Response>()
      .setHeader('Retry-After', exception.retryAfter);

    super.catch(exception, host);
  }
}
