import { Controller, Get, INestApplication } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'net';
import {
  RateLimitException,
  RateLimitExceptionFilter,
} from './rate-limit.exception';

@Controller()
class LimitedController {
  @Get()
  get() {
    throw new RateLimitException('Slow down', 1500);
  }
}

describe('RateLimitExceptionFilter', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [LimitedController],
      providers: [{ provide: APP_FILTER, useClass: RateLimitExceptionFilter }],
    }).compile();

    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1');
  });

  afterAll(() => app.close());

  it('sends the body and the Retry-After header', async () => {
    const { port } = app.getHttpServer().address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}/`);

    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('2');
    await expect(response.json()).resolves.toEqual({
      statusCode: 429,
      message: 'Slow down',
      error: 'RateLimitException',
    });
  });
});
