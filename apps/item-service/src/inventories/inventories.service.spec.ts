import { RedisService } from '@liaoliaots/nestjs-redis';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { NestEventsService } from '@tf2-automatic/nestjs-events';
import { RelayService } from '@tf2-automatic/nestjs-relay';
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

  function createService(parseError: Error) {
    return new InventoriesService(
      {} as NestEventsService,
      {
        getTF2Inventory: jest.fn().mockResolvedValue([{}]),
      } as unknown as BotsService,
      {
        getTF2Parser: () => ({
          extract: () => [{ assetid: '1' }, {}],
          parse: jest.fn().mockRejectedValue(parseError),
        }),
      } as unknown as SchemaService,
      {
        getBotBySteamID: jest
          .fn()
          .mockResolvedValue({ steamid64: steamid.getSteamID64() }),
      } as unknown as ManagerService,
      { getOrThrow: () => ({}) } as unknown as RedisService,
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

  it('returns a default item for an unknown item', async () => {
    const service = createService(new NotFoundException('Item not found'));

    await expect(service.fetchInventoryBySteamID(steamid)).resolves.toEqual([
      expect.objectContaining({ assetid: '1', defindex: -1, quality: -1 }),
    ]);
  });
});
