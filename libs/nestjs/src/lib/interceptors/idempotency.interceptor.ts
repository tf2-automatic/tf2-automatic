import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import NodeCache from 'node-cache';
import objectHash from 'object-hash';
import { from, lastValueFrom, Observable, of, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';

interface IdempotencyResponse {
  statusCode: number;
  body: any;
  timestamp: string;
  hash: string;
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly store = new NodeCache({
    stdTTL: 60 * 60,
    deleteOnExpire: true,
    useClones: false,
  });

  private readonly pending = new Map<
    string,
    { hash: string; result: Promise<unknown> }
  >();

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<any>> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    if (request.method !== 'POST') {
      return next.handle();
    }

    const idempotencyKey = request.headers['x-idempotency-key'];
    if (!idempotencyKey) {
      return next.handle();
    }

    if (Array.isArray(idempotencyKey)) {
      throw new BadRequestException('Multiple idempotency keys provided');
    }

    const hash = objectHash({
      body: request.body,
      path: request.path,
    });

    const pending = this.pending.get(idempotencyKey);
    const value = this.store.get<IdempotencyResponse>(idempotencyKey);

    const previous = pending ?? value;
    if (previous !== undefined && hash !== previous.hash) {
      throw new BadRequestException(
        'Idempotency key was already used with different request parameters',
      );
    }

    if (pending !== undefined) {
      return from(pending.result);
    }

    if (value !== undefined) {
      response.status(value.statusCode);
      response.setHeader('X-Idempotency-Cached', 'true');
      response.setHeader('X-Idempotency-Created', value.timestamp);
      return of(value.body);
    }

    const response$ = next.handle().pipe(
      tap((data) => {
        const result: IdempotencyResponse = {
          statusCode: response.statusCode,
          body: data,
          timestamp: new Date().toISOString(),
          hash,
        };

        this.store.set(idempotencyKey, result);
        return data;
      }),
      catchError((error) => {
        const httpError =
          error instanceof HttpException
            ? error
            : new InternalServerErrorException();

        const status = httpError.getStatus();

        if (status < 500 || status >= 600) {
          const result: IdempotencyResponse = {
            statusCode: httpError.getStatus(),
            body: httpError.getResponse(),
            timestamp: new Date().toISOString(),
            hash,
          };

          this.store.set(idempotencyKey, result);
        } else {
          this.store.del(idempotencyKey);
        }

        return throwError(() => error);
      }),
    );

    const result = lastValueFrom(response$, {
      defaultValue: undefined,
    }).finally(() => this.pending.delete(idempotencyKey));
    this.pending.set(idempotencyKey, { hash, result });

    return from(result);
  }
}
