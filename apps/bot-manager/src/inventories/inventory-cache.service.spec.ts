import {
  INVENTORY_EVENTS_EXPIRE_TIME,
  InventoryCacheService,
} from './inventory-cache.service';
import { InventoryChangedEventReason } from '@tf2-automatic/bot-manager-data';
import { unpack } from 'msgpackr';
import SteamID from 'steamid';
import { mock } from '@tf2-automatic/testing';

jest.mock('@tf2-automatic/locking', () => ({
  LockDuration: { SHORT: 1 },
  Locker: class {
    using(_keys: string[], _d: number, fn: (s: unknown) => unknown) {
      return fn({ aborted: false });
    }
  },
}));

const item = (assetid: string) => ({
  assetid,
  id: assetid,
  appid: 440,
  contextid: '2',
});

describe('InventoryCacheService', () => {
  let cache: InventoryCacheService;
  let redis: ReturnType<typeof mock.createMemoryRedis>;
  let publishEvent: jest.Mock;

  const steamid = new SteamID('76561198000000001');
  const steamid64 = steamid.getSteamID64();
  const now = Math.floor(Date.now() / 1000);
  const key = `inventory:${steamid64}:440:2`;

  beforeEach(() => {
    redis = mock.createMemoryRedis();
    publishEvent = jest.fn();
    cache = new InventoryCacheService(
      { getOrThrow: () => redis.redis } as never,
      { publishEvent } as never,
    );
  });

  const update = (lost: string[], gained: object[]) =>
    cache.updateInventory(
      { steamid64, appid: 440, contextid: '2' },
      lost,
      gained as never,
      InventoryChangedEventReason.ExchangeDetails,
    );
  const receive = () => update([], [item('2')]);
  const lose = (assetid: string) => update([assetid], []);
  const load = (items: object[], timestamp = now) =>
    cache.saveInventory(steamid, 440, '2', {
      timestamp,
      bot: steamid64,
      error: null,
      result: items as never,
    });
  const cached = () =>
    [...(redis.hashes.get(key)?.keys() ?? [])]
      .filter((field) => field.startsWith('item:'))
      .map((field) => field.slice('item:'.length));

  it('removes items that were lost before the load finished', async () => {
    await lose('1');
    await load([item('1'), item('3')]);

    expect(cached()).toEqual(['3']);
    expect(publishEvent.mock.calls[0][2]).toMatchObject({ itemCount: 1 });
  });

  it('keeps items from Steam that were lost before the load started', async () => {
    await lose('1');
    await load([item('1')], now + 60);

    expect(cached()).toEqual(['1']);
  });

  it('adds items that were gained after the load started', async () => {
    await receive();
    await load([item('3')]);

    expect(cached().sort()).toEqual(['2', '3']);
  });

  it('does not add items that were gained before the load started', async () => {
    await receive();
    await load([item('3')], now + 60);

    expect(cached()).toEqual(['3']);
  });

  it('does not add an item that was gained and lost during the load', async () => {
    await receive();
    await lose('2');
    await load([]);

    expect(cached()).toEqual([]);
  });

  it('does not add an item that was lost before its details arrived', async () => {
    await load([]);
    await lose('2');
    await receive();

    expect(cached()).toEqual([]);

    await load([]);
    expect(cached()).toEqual([]);
  });

  it('keeps the item from Steam if it was also gained', async () => {
    await receive();
    await load([{ ...item('2'), pos: 1 }]);

    const saved = redis.hashes.get(key)?.get('item:2') as Buffer;
    expect(unpack(saved)).toHaveProperty('pos', 1);
  });

  it('keeps the rest of a stack that was traded', async () => {
    await lose('1');
    await load([{ ...item('1'), amount: 5 }]);

    expect(cached()).toEqual(['1']);
  });

  it('does not change a cached error', async () => {
    await cache.saveInventory(steamid, 440, '2', {
      timestamp: now,
      bot: steamid64,
      error: { statusCode: 401, message: 'Inventory is private' } as never,
      result: null,
    });

    await receive();

    expect(redis.hashes.get(key)?.has('error')).toBe(true);
    expect(cached()).toEqual([]);
    expect(publishEvent).not.toHaveBeenCalled();
  });

  it('forgets old events', async () => {
    jest.useFakeTimers({ now: now * 1000 });
    try {
      await lose('1');
      jest.advanceTimersByTime(INVENTORY_EVENTS_EXPIRE_TIME * 1000);
      await lose('2');
    } finally {
      jest.useRealTimers();
    }

    await load([item('1'), item('2')]);
    expect(cached()).toEqual(['1']);
  });
});
