import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  InternalServerErrorException,
} from '@nestjs/common';
import { lastValueFrom, map, of, throwError, timer } from 'rxjs';
import { IdempotencyInterceptor } from './idempotency.interceptor';

function createContext(body = { a: 1 }): ExecutionContext {
  const request = {
    method: 'POST',
    path: '/test',
    body,
    headers: { 'x-idempotency-key': 'key' },
  };
  const response = { statusCode: 201, status: jest.fn(), setHeader: jest.fn() };

  return {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ExecutionContext;
}

describe('IdempotencyInterceptor', () => {
  let interceptor: IdempotencyInterceptor;

  beforeEach(() => {
    interceptor = new IdempotencyInterceptor();
  });

  async function run(context: ExecutionContext, next: CallHandler) {
    return lastValueFrom(await interceptor.intercept(context, next));
  }

  it('does not cache 500 responses', async () => {
    const handle = jest
      .fn()
      .mockReturnValueOnce(
        throwError(() => new InternalServerErrorException('timeout')),
      )
      .mockReturnValueOnce(of('ok'));
    const next = { handle } as CallHandler;

    await expect(run(createContext(), next)).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );

    // Retry with same key must reach the handler again
    await expect(run(createContext(), next)).resolves.toBe('ok');
    expect(handle).toHaveBeenCalledTimes(2);
  });

  it('caches 400 responses', async () => {
    const handle = jest
      .fn()
      .mockReturnValue(throwError(() => new BadRequestException('bad')));
    const next = { handle } as CallHandler;

    await expect(run(createContext(), next)).rejects.toBeInstanceOf(
      BadRequestException,
    );

    // Cached error is replayed without calling the handler
    await expect(run(createContext(), next)).resolves.toEqual(
      expect.objectContaining({ statusCode: 400 }),
    );
    expect(handle).toHaveBeenCalledTimes(1);
  });

  it('shares the result with a request that arrives before the first is done', async () => {
    const next = { handle: jest.fn(() => timer(20).pipe(map(() => 'ok'))) };

    const results = await Promise.all([
      run(createContext(), next),
      run(createContext(), next),
    ]);

    expect(results).toEqual(['ok', 'ok']);
    expect(next.handle).toHaveBeenCalledTimes(1);
  });

  it('shares a 500 response and lets a later retry reach the handler', async () => {
    const error = new InternalServerErrorException('timeout');
    const next = {
      handle: jest.fn(() =>
        timer(20).pipe(
          map(() => {
            throw error;
          }),
        ),
      ),
    };

    const results = await Promise.allSettled([
      run(createContext(), next),
      run(createContext(), next),
    ]);

    expect(results).toEqual([
      { status: 'rejected', reason: error },
      { status: 'rejected', reason: error },
    ]);
    expect(next.handle).toHaveBeenCalledTimes(1);

    await expect(run(createContext(), next)).rejects.toBe(error);
    expect(next.handle).toHaveBeenCalledTimes(2);
  });

  it('rejects a different body while the first request is running', async () => {
    const next = { handle: jest.fn(() => timer(20).pipe(map(() => 'ok'))) };

    const [first, second] = await Promise.allSettled([
      run(createContext(), next),
      run(createContext({ a: 2 }), next),
    ]);

    expect(first).toEqual({ status: 'fulfilled', value: 'ok' });
    expect(second).toEqual({
      status: 'rejected',
      reason: expect.any(BadRequestException),
    });
    expect(next.handle).toHaveBeenCalledTimes(1);
  });

  it('caches the result when the first client disconnects', async () => {
    const next = { handle: jest.fn(() => timer(20).pipe(map(() => 'ok'))) };

    const first = await interceptor.intercept(createContext(), next);
    first.subscribe().unsubscribe();
    await lastValueFrom(timer(40));

    await expect(run(createContext(), next)).resolves.toBe('ok');
    expect(next.handle).toHaveBeenCalledTimes(1);
  });
});
