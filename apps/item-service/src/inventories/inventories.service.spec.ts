import { RedisService } from '@liaoliaots/nestjs-redis';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { NestEventsService } from '@tf2-automatic/nestjs-events';
import { RelayService } from '@tf2-automatic/nestjs-relay';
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

  function createService(parseError?: Error, redis: object = {}) {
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

  it.each([
    ['uses an inventory that was loaded in time', 100, [true], 100],
    ['loads an old inventory again', 99, [true, false], 101],
  ])('%s', async (_, timestamp, useCache, used) => {
    const getEconParser = jest.fn(() => ({}));
    const fetchInventoryBySteamID = jest
      .fn()
      .mockResolvedValueOnce({ timestamp, items: [] })
      .mockResolvedValueOnce({ timestamp: 101, items: [] });

    const service = new InventoriesService(
      {} as NestEventsService,
      {} as BotsService,
      { getEconParser } as unknown as SchemaService,
      {
        getBotBySteamID: async () => null,
        fetchInventoryBySteamID,
      } as unknown as ManagerService,
      { getOrThrow: () => ({}) } as unknown as RedisService,
      {} as RelayService,
      { opts: {} } as never,
      {} as ClsService,
    );

    await service.fetchInventoryBySteamID(steamid, true, 100);

    expect(fetchInventoryBySteamID.mock.calls.map((call) => call[1])).toEqual(
      useCache,
    );
    expect(getEconParser).toHaveBeenCalledWith(
      expect.objectContaining({ time: used }),
    );
  });

  describe('cache of the bot-manager', () => {
    const time = Math.floor(Date.now() / 1000);
    const metadata = { steamid64: steamid.getSteamID64(), time };
    const inventory = { appid: 440, contextid: '2' };

    let job: { data: object; [key: string]: unknown } | undefined;
    let activeId: string | undefined;
    let add: jest.Mock;
    let handlers: Record<string, (event: object) => Promise<void>>;
    let service: InventoriesService;

    beforeEach(async () => {
      job = undefined;
      activeId = undefined;
      handlers = {};

      add = jest.fn(async (id: string, data: object) => {
        const added = {
          id,
          data,
          timestamp: Date.now(),
          delay: 0,
          getState: async () => (id === activeId ? 'active' : 'waiting'),
          updateData: async (updated: object) => {
            added.data = updated;
          },
          changeDelay: async () => undefined,
        };
        job = added;
        return added;
      });
      const queue = {
        opts: {},
        getJob: async (id: string) => (job?.id === id ? job : undefined),
        add,
      };

      service = new InventoriesService(
        {
          subscribe: async (
            _: string,
            __: string,
            [type]: string[],
            handler: (event: object) => Promise<void>,
          ) => {
            handlers[type] = handler;
          },
        } as unknown as NestEventsService,
        {} as BotsService,
        {} as SchemaService,
        {} as ManagerService,
        {
          getOrThrow: () => ({ hget: async () => null }),
        } as unknown as RedisService,
        {} as RelayService,
        queue as never,
        { has: () => false } as unknown as ClsService,
      );
      await service.onApplicationBootstrap();
    });

    const changed = () =>
      handlers['inventories.changed']({
        type: 'inventories.changed',
        data: inventory,
        metadata,
      });
    const loaded = () =>
      handlers['inventories.loaded']({
        type: 'inventories.loaded',
        data: inventory,
        metadata,
      });
    const gained = () => handlers['tf2.gained']({ data: {}, metadata });
    const data = () => job?.data;

    it('is used after an inventory was loaded or changed', async () => {
      await loaded();
      expect(data()).toMatchObject({ options: { useCache: true } });

      await changed();
      expect(data()).toMatchObject({ options: { useCache: true } });
    });

    it.each([
      ['a user asks to load the inventory', () => service.addJob(steamid)],
      ['a bot gets a TF2 item', () => gained()],
    ])('is not used if %s', async (_, load) => {
      await load();
      expect(data()).toMatchObject({ options: { useCache: false } });

      // The waiting job must still load from Steam
      await changed();
      expect(data()).toMatchObject({ options: { useCache: false } });
    });

    it.each([
      ['a bot gets a TF2 item', () => gained()],
      ['the inventory changed', () => changed()],
      ['the inventory was loaded', () => loaded()],
    ])('loads again after an active job if %s', async (_, send) => {
      await service.addJob(steamid);
      activeId = job?.id as string;

      // A user gets the active job
      await service.addJob(steamid);
      expect(add).toHaveBeenCalledTimes(1);

      await send();
      expect(add).toHaveBeenCalledTimes(2);
      expect(job?.id).not.toBe(activeId);
    });

    it('is not used if a user asks while a cached load is waiting', async () => {
      await changed();
      await service.addJob(steamid);

      expect(data()).toMatchObject({ options: { useCache: false } });
    });
  });
});
