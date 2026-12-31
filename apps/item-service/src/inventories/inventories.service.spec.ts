import { RedisService } from '@liaoliaots/nestjs-redis';
import { HttpService } from '@nestjs/axios';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { NestEventsService } from '@tf2-automatic/nestjs-events';
import { RelayService } from '@tf2-automatic/nestjs-relay';
import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { pack } from 'msgpackr';
import { ClsService } from 'nestjs-cls';
import SteamID from 'steamid';
import { BotsService } from '../bots/bots.service';
import { ManagerService } from '../manager/manager.service';
import { SchemaService } from '../schema/schema.service';
import { InventoriesService } from './inventories.service';

jest.mock('@tf2-automatic/config', () => ({
  ...jest.requireActual('@tf2-automatic/config'),
  getUserAgentOrThrow: () => 'test',
}));

jest.mock('bullmq', () => ({
  ...jest.requireActual('bullmq'),
  QueueEvents: jest.fn(),
}));

describe('InventoriesService', () => {
  const steamid = new SteamID('76561198120070906');

  function createService(
    parseError?: Error,
    redis: object = {},
    botsService: object = {
      getTF2Inventory: jest.fn().mockResolvedValue([{}]),
    },
    managerService: object = {},
  ) {
    return new InventoriesService(
      {} as NestEventsService,
      botsService as BotsService,
      {
        getEconParser: () => ({}),
        getTF2Parser: () => ({
          extract: () => [{ assetid: '1' }, {}],
          parse: jest.fn().mockRejectedValue(parseError),
        }),
      } as unknown as SchemaService,
      {
        getBotBySteamID: jest
          .fn()
          .mockResolvedValue({ steamid64: steamid.getSteamID64() }),
        ...managerService,
      } as unknown as ManagerService,
      { getOrThrow: () => redis } as unknown as RedisService,
      {} as RelayService,
      { opts: {} } as never,
      {} as ClsService,
    );
  }

  it('rejects if the schema is missing', async () => {
    const service = createService(new NotFoundException('Schema not found'));

    await expect(service.fetchInventoryBySteamID(steamid)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('uses the Steam inventory if the bot does not answer in time', async () => {
    const adapter = jest.fn(async (config: InternalAxiosRequestConfig) => {
      throw new AxiosError('timeout exceeded', AxiosError.ECONNABORTED, config);
    });
    const fetchInventoryBySteamID = jest
      .fn()
      .mockResolvedValue({ items: [], timestamp: 1 });
    const service = createService(
      undefined,
      {},
      new BotsService(
        new HttpService(axios.create({ adapter, timeout: 60000 })),
        {} as ManagerService,
      ),
      { fetchInventoryBySteamID },
    );

    await expect(service.fetchInventoryBySteamID(steamid)).resolves.toEqual([]);
    expect(adapter).toHaveBeenCalledWith(
      expect.objectContaining({ timeout: 5000 }),
    );
    expect(fetchInventoryBySteamID).toHaveBeenCalledTimes(1);
  });

  it('returns a default item for an unknown item', async () => {
    const service = createService(new NotFoundException('Item not found'));

    await expect(service.fetchInventoryBySteamID(steamid)).resolves.toEqual([
      expect.objectContaining({ assetid: '1', defindex: -1, quality: -1 }),
    ]);
  });

  it.each([
    ['a cached error', [Buffer.from('1'), pack({ statusCode: 403 }), null]],
    ['an expired inventory', [null, null, null]],
  ])('treats %s as a missing inventory', async (_, fields) => {
    const service = createService(undefined, {
      hmgetBuffer: async () => fields,
    });

    await expect(service.getItemByAsset(steamid, '1')).rejects.toThrow(
      'Inventory not found',
    );
  });
});
