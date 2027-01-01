import {
  INVENTORY_EVENTS_EXPIRE_TIME,
  InventoriesService,
  TRADE_TIME_MARGIN,
} from './inventories.service';
import { pack, unpack } from 'msgpackr';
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

jest.mock('@tf2-automatic/queue', () => ({
  QueueManagerWithEvents: class {},
  CustomWorkerHost: class {
    logger = { debug: jest.fn() };
  },
  bullWorkerSettings: {},
  selectBot: jest.fn(),
  botAttemptErrorHandler: jest.fn(),
  errorToEvent: jest.fn(),
  CustomUnrecoverableError: class {},
}));

const item = (assetid: string) => ({
  assetid,
  id: assetid,
  appid: 440,
  contextid: '2',
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Priv = any;

describe('InventoriesService', () => {
  let service: InventoriesService;
  let redis: ReturnType<typeof mock.createMemoryRedis>;
  let publishEvent: jest.Mock;

  const ours = new SteamID('76561198000000001').getSteamID64();
  const theirs = new SteamID('76561198000000002').getSteamID64();
  const now = Math.floor(Date.now() / 1000);
  const keyOf = (steamid64: string) => `inventory:${steamid64}:440:2`;

  beforeEach(() => {
    redis = mock.createMemoryRedis();
    publishEvent = jest.fn();
    service = new InventoriesService(
      { getOrThrow: () => redis.redis } as never,
      {} as never,
      {} as never,
      {} as never,
      { publishEvent } as never,
      {} as never,
    );
  });

  const cachedWith = (...assetids: string[]) =>
    new Map<string, Buffer>([
      ['timestamp', Buffer.from(String(now))],
      ...assetids.map((id): [string, Buffer] => ['item:' + id, pack(item(id))]),
    ]);

  const exchangeEvent = (
    details: object,
    updatedAt = now,
    escrowEndsAt: number | null = null,
  ) =>
    ({
      metadata: { steamid64: ours },
      data: {
        offer: { partner: theirs, updatedAt, escrowEndsAt },
        details: { receivedItems: [], sentItems: [], ...details },
      },
    }) as never;

  it('removes the old assetid from the sender when an item moves', async () => {
    // Item received by us, so the old id lived in the partner's inventory
    redis.hashes.set(keyOf(theirs), cachedWith('1'));
    redis.hashes.set(keyOf(ours), cachedWith());

    await (service as Priv).handleAddInventoryItems(
      exchangeEvent({ receivedItems: [{ ...item('1'), new_assetid: '2' }] }),
    );

    expect(redis.hashes.get(keyOf(theirs))?.has('item:1')).toBe(false);
    expect(redis.hashes.get(keyOf(ours))?.has('item:2')).toBe(true);
  });

  it('removes the traded assetid from the receiver on rollback', async () => {
    // We received item 1 as 2, then it was rolled back to the partner as 3
    redis.hashes.set(keyOf(ours), cachedWith('2'));
    redis.hashes.set(keyOf(theirs), cachedWith());

    await (service as Priv).handleAddInventoryItems(
      exchangeEvent({
        receivedItems: [
          { ...item('1'), new_assetid: '2', rollback_new_assetid: '3' },
        ],
      }),
    );

    expect(redis.hashes.get(keyOf(ours))?.has('item:2')).toBe(false);
    expect(redis.hashes.get(keyOf(theirs))?.has('item:3')).toBe(true);
  });

  describe('trades during a load', () => {
    // We receive item 1 from the partner, and it gets asset id 2
    const old = now - TRADE_TIME_MARGIN - 1;
    const receive = (
      tradedAt = now,
      escrowEndsAt: number | null = null,
      rest = {},
    ) =>
      (service as Priv).handleAddInventoryItems(
        exchangeEvent(
          { receivedItems: [{ ...item('1'), new_assetid: '2', ...rest }] },
          tradedAt,
          escrowEndsAt,
        ),
      );
    const lose = (assetid: string) =>
      (service as Priv).handleItemLost({
        metadata: { steamid64: ours },
        data: { id: assetid },
      });
    const load = (items: object[], timestamp = now, steamid64 = ours) =>
      service.saveInventory(new SteamID(steamid64), 440, '2', {
        timestamp,
        bot: ours,
        error: null,
        result: items as never,
      });
    const cached = (steamid64 = ours) =>
      [...(redis.hashes.get(keyOf(steamid64))?.keys() ?? [])]
        .filter((field) => field.startsWith('item:'))
        .map((field) => field.slice('item:'.length));

    it('removes items that were lost before the load finished', async () => {
      await lose('1');
      await load([item('1'), item('3')]);

      expect(cached()).toEqual(['3']);
      expect(publishEvent.mock.calls[0][2]).toMatchObject({ itemCount: 1 });
    });

    it('keeps items that Steam still returns long after they were lost', async () => {
      await lose('1');
      await load([item('1')], now + 2 * TRADE_TIME_MARGIN);

      expect(cached()).toEqual(['1']);
    });

    it('adds items that were gained after the load started', async () => {
      await receive();
      await load([item('3')]);
      await load([item('1')], now, theirs);

      expect(cached()).toEqual(['3', '2']);
      expect(cached(theirs)).toEqual([]);
    });

    it('does not add items from a trade long before the load started', async () => {
      await receive(old);
      await load([item('3')]);

      expect(cached()).toEqual(['3']);
    });

    it('adds items that Steam did not return right after the trade', async () => {
      await receive(now - 2);
      await load([item('3')]);
      expect(cached()).toEqual(['3', '2']);
    });

    it('adds items to an inventory that was loaded right after the trade', async () => {
      await load([item('3')]);
      await receive(now - 2);

      expect(cached()).toEqual(['3', '2']);
    });

    it('adds items that were in escrow or rolled back', async () => {
      await load([]);
      await receive(old, old);
      expect(cached()).toEqual(['2']);

      await load([], now, theirs);
      await receive(old, null, { rollback_new_assetid: '4' });
      expect(cached(theirs)).toEqual(['4']);
      expect(cached()).toEqual([]);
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

    it('ignores late details if the inventory was loaded after the trade', async () => {
      await load([item('3')]);
      publishEvent.mockClear();

      await receive(old);

      expect(cached()).toEqual(['3']);
      expect(publishEvent).not.toHaveBeenCalled();
    });

    it('keeps the item from Steam if it was also gained', async () => {
      await receive();
      await load([{ ...item('2'), pos: 1 }]);

      const saved = redis.hashes.get(keyOf(ours))?.get('item:2') as Buffer;
      expect(unpack(saved)).toHaveProperty('pos', 1);
    });

    it('keeps the rest of a stack that was traded', async () => {
      await lose('1');
      await load([{ ...item('1'), amount: 5 }]);

      expect(cached()).toEqual(['1']);
    });

    it('removes a cached error when items are gained', async () => {
      await service.saveInventory(new SteamID(ours), 440, '2', {
        timestamp: now,
        bot: ours,
        error: { statusCode: 401, message: 'Inventory is private' } as never,
        result: null,
      });

      // The error is newer than this trade
      await receive(old);
      await lose('5');
      expect(redis.hashes.has(keyOf(ours))).toBe(true);

      await receive();
      expect(redis.hashes.has(keyOf(ours))).toBe(false);
      expect(publishEvent.mock.calls[0][2]).toMatchObject({
        steamid64: ours,
        gained: [{ assetid: '2' }],
      });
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
});
