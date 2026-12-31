import { RedisService } from '@liaoliaots/nestjs-redis';
import { HttpService } from '@nestjs/axios';
import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestEventsService } from '@tf2-automatic/nestjs-events';
import { NestStorageService } from '@tf2-automatic/nestjs-storage';
import { EconParserSchema, TF2ParserSchema } from '@tf2-automatic/tf2-format';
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

  const options = { time: 1, useClosestSchema: false };

  // Redis hashes of one schema with a single item
  const hashes: Record<string, Record<string, Buffer>> = {
    '1:schema:items-game': { '5021': pack({ def_index: '5021' }) },
    '1:schema:items': {
      '5021': pack({ defindex: 5021, name: 'Key', item_class: 'tool' }),
    },
    '1:schema:items:name': { key: pack(['5021']) },
  };

  const redis = {
    // The last check was a moment ago
    get: jest.fn(async () => Math.floor(Date.now() / 1000).toString()),
    set: jest.fn(),
    hgetallBuffer: jest.fn(async () => ({
      '1': pack({ time: 1, version: currentUrl }),
    })),
    hmgetBuffer: jest.fn(async (key: string, ...fields: string[]) =>
      fields.map((field) => hashes[key]?.[field] ?? null),
    ),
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

  it('only rejects the unknown defindex of a batch', async () => {
    const { schema } = service.getTF2Parser(options) as unknown as {
      schema: TF2ParserSchema;
    };

    const [known, unknown] = await Promise.allSettled([
      schema.fetchItemsGameItemByDefindex(5021),
      schema.fetchItemsGameItemByDefindex(1),
    ]);

    expect(known).toEqual({
      status: 'fulfilled',
      value: { def_index: '5021' },
    });
    expect(unknown).toEqual({
      status: 'rejected',
      reason: expect.any(NotFoundException),
    });
  });

  it('only rejects the unknown name of a batch', async () => {
    const { schema } = service.getEconParser(options) as unknown as {
      schema: EconParserSchema;
    };

    const [known, unknown] = await Promise.allSettled([
      schema.fetchDefindexByName('Key'),
      schema.fetchDefindexByName('Unknown'),
    ]);

    expect(known).toEqual({ status: 'fulfilled', value: 5021 });
    expect(unknown).toEqual({
      status: 'rejected',
      reason: expect.any(NotFoundException),
    });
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
