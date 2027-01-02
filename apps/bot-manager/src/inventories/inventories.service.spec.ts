import { InventoriesService } from './inventories.service';
import { InventoryCacheService } from './inventory-cache.service';
import { pack } from 'msgpackr';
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
  let cache: InventoryCacheService;
  let redis: ReturnType<typeof mock.createMemoryRedis>;
  let publishEvent: jest.Mock;

  const ours = new SteamID('76561198000000001').getSteamID64();
  const theirs = new SteamID('76561198000000002').getSteamID64();
  const now = Math.floor(Date.now() / 1000);
  const keyOf = (steamid64: string) => `inventory:${steamid64}:440:2`;

  beforeEach(() => {
    redis = mock.createMemoryRedis();
    publishEvent = jest.fn();
    cache = new InventoryCacheService(
      { getOrThrow: () => redis.redis } as never,
      { publishEvent } as never,
    );
    service = new InventoriesService(
      {} as never,
      {} as never,
      {} as never,
      cache,
      {} as never,
    );
  });

  const cachedWith = (...assetids: string[]) =>
    new Map<string, Buffer>([
      ['timestamp', Buffer.from(String(now))],
      ...assetids.map((id): [string, Buffer] => ['item:' + id, pack(item(id))]),
    ]);

  const exchangeEvent = (details: object) =>
    ({
      metadata: { steamid64: ours },
      data: {
        offer: { partner: theirs },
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

  it('removes an item that was lost in TF2', async () => {
    redis.hashes.set(keyOf(ours), cachedWith('1', '2'));

    await (service as Priv).handleItemLost({
      metadata: { steamid64: ours },
      data: { id: '1' },
    });

    expect(redis.hashes.get(keyOf(ours))?.has('item:1')).toBe(false);
    expect(redis.hashes.get(keyOf(ours))?.has('item:2')).toBe(true);
  });

  it.each([
    ['loads again when a request without cache joins an older load', false, 2],
    ['accepts an older load when the cache is allowed', true, 1],
  ])('%s', async (_, useCache, loads) => {
    const started = [now - 60, now + 60];
    const addJob = jest.fn();
    const waitUntilFinished = jest.fn(() =>
      cache.saveInventory(new SteamID(ours), 440, '2', {
        timestamp: started[addJob.mock.calls.length - 1],
        bot: ours,
        error: null,
        result: [],
      }),
    );
    (service as Priv).queueManager = { addJob, waitUntilFinished };

    const { timestamp } = await service.fetchInventory(
      new SteamID(ours),
      440,
      '2',
      useCache,
    );

    expect(addJob).toHaveBeenCalledTimes(loads);
    expect(timestamp).toBe(started[loads - 1]);
  });

  it('loads once when a request without cache starts the load', async () => {
    const addJob = jest.fn();
    const waitUntilFinished = () =>
      cache.saveInventory(new SteamID(ours), 440, '2', {
        timestamp: Math.floor(Date.now() / 1000),
        bot: ours,
        error: null,
        result: [],
      });
    (service as Priv).queueManager = { addJob, waitUntilFinished };

    await service.fetchInventory(new SteamID(ours), 440, '2', false);

    expect(addJob).toHaveBeenCalledTimes(1);
  });
});
