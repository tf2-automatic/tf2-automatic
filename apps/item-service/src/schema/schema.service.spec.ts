import { RedisService } from '@liaoliaots/nestjs-redis';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { NestEventsService } from '@tf2-automatic/nestjs-events';
import { NestStorageService } from '@tf2-automatic/nestjs-storage';
import { pack } from 'msgpackr';
import { SchemaService } from './schema.service';

jest.mock('bullmq', () => ({
  ...jest.requireActual('bullmq'),
  FlowProducer: jest.fn(),
}));

describe('SchemaService', () => {
  const updateTimeout = 5 * 60 * 1000;
  const currentUrl = 'https://example.com/items_game.1.txt';
  const newUrl = 'https://example.com/items_game.2.txt';

  const queue = { add: jest.fn() };

  const redis = {
    // The last check was a moment ago
    get: jest.fn(async () => Math.floor(Date.now() / 1000).toString()),
    set: jest.fn(),
    hgetallBuffer: jest.fn(async () => ({
      '1': pack({ time: 1, version: currentUrl }),
    })),
  };

  const service = new SchemaService(
    queue as never,
    { getOrThrow: () => redis } as unknown as RedisService,
    {} as NestEventsService,
    {
      getOrThrow: () => ({ updateTimeout }),
    } as unknown as ConfigService<never>,
    {} as NestStorageService,
    {} as HttpService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createJobsIfNewUrl', () => {
    it('adds a deduplicated job for a new url despite a recent check', async () => {
      await service.createJobsIfNewUrl(newUrl);

      expect(redis.set).toHaveBeenCalledWith(
        'schema:last-checked',
        expect.any(Number),
      );
      expect(queue.add).toHaveBeenCalledTimes(1);
      expect(queue.add).toHaveBeenCalledWith(
        'url',
        { time: expect.any(Number), force: false },
        { deduplication: { id: newUrl, ttl: updateTimeout } },
      );
    });

    it('adds nothing for the current url', async () => {
      await service.createJobsIfNewUrl(currentUrl);

      expect(redis.set).not.toHaveBeenCalled();
      expect(queue.add).not.toHaveBeenCalled();
    });
  });
});
