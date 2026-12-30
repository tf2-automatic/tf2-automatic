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
    hmgetBuffer: jest.fn(async (key: string, ...fields: string[]) =>
      fields.map((field) => hashes[key]?.[field] ?? null),
    ),
  };

  const service = new SchemaService(
    {} as never,
    { getOrThrow: () => redis } as unknown as RedisService,
    {} as NestEventsService,
    {
      getOrThrow: () => ({ updateTimeout: 0 }),
    } as unknown as ConfigService<never>,
    {} as NestStorageService,
    {} as HttpService,
  );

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
});
