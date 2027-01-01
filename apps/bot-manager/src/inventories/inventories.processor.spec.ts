import { AxiosError, AxiosHeaders } from 'axios';
import { DelayedError } from 'bullmq';
import { AsyncLocalStorage } from 'async_hooks';
import { ClsService } from 'nestjs-cls';
import { ConfigService } from '@nestjs/config';
import { mock } from '@tf2-automatic/testing';
import { of, throwError } from 'rxjs';
import SteamID from 'steamid';
import { BotSelectorService } from '../heartbeats/bot-selector.service';
import { InventoriesProcessor } from './inventories.processor';
import { InventoriesService } from './inventories.service';
import {
  INVENTORY_PAGES_EXPIRE_TIME,
  InventoryCacheService,
} from './inventory-cache.service';

jest.mock('@tf2-automatic/locking', () => ({
  LockDuration: { SHORT: 1 },
  Locker: class {
    using(_keys: string[], _d: number, fn: (s: unknown) => unknown) {
      return fn({ aborted: false });
    }
  },
}));

jest.mock('@tf2-automatic/queue', () => ({
  ...jest.requireActual('@tf2-automatic/queue'),
  QueueManagerWithEvents: class {},
}));

const A = '76561198000000001';
const B = '76561198000000002';
const OWNER = '76561198000000005';
const START = 1_800_000_000_000;

const item = (assetid: string) => ({ assetid, appid: 440, contextid: '2' });

function failed(status: number, headers = {}) {
  const err = new AxiosError('Request failed');
  err.response = {
    status,
    statusText: '',
    data: { message: 'Failed', statusCode: status },
    headers,
    config: { headers: new AxiosHeaders() },
  };
  return err;
}

describe('InventoriesProcessor', () => {
  let now: number;
  let running: string[];
  let limits: Map<string, number>;
  let memory: ReturnType<typeof mock.createMemoryRedis>;
  let cache: InventoryCacheService;
  let processor: InventoriesProcessor;
  let job: {
    timestamp: number;
    data: { retry?: object; state: Record<string, unknown> };
  };

  // Called with the steamid64 of the bot, the cursor and the url
  const load = jest.fn();

  const makeJob = () => ({
    id: '1',
    queueName: 'inventories',
    timestamp: now,
    attemptsMade: 0,
    updateData: jest.fn().mockResolvedValue(undefined),
    moveToDelayed: jest.fn().mockResolvedValue(undefined),
    data: {
      type: 'load',
      metadata: {},
      state: {},
      options: { steamid64: OWNER, appid: 440, contextid: '2' },
    },
  });

  const page = (assetids: string[], cursor: string | null) => ({
    items: assetids.map((assetid, i) => ({ ...item(assetid), pos: i + 1 })),
    cursor,
    total: 5,
  });

  const run = () => processor.process(job as never, 'token');
  const expectNextPage = () =>
    expect(run()).rejects.toBeInstanceOf(DelayedError);
  const inventory = async () => {
    const { items, timestamp } = await cache.getInventory(
      new SteamID(OWNER),
      440,
      '2',
      false,
    );
    return {
      assetids: items.map(({ assetid }) => assetid),
      positions: items.map(({ pos }) => pos),
      timestamp,
    };
  };
  const requests = () => load.mock.calls.map(([bot, cursor]) => [bot, cursor]);

  beforeEach(() => {
    now = START;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    running = [A];
    limits = new Map();
    load.mockReset();
    memory = mock.createMemoryRedis();
    const bot = (steamid64: string) => ({
      steamid64,
      host: `bot-${steamid64}`,
      port: 1,
      rateLimitGroup: steamid64,
    });
    const cls = new ClsService(new AsyncLocalStorage());
    cache = new InventoryCacheService(
      { getOrThrow: () => memory.redis } as never,
      { publishEvent: jest.fn() } as never,
    );
    processor = new InventoriesProcessor(
      new InventoriesService(
        {
          get: (url: string, { params }: { params: { cursor?: string } }) => {
            try {
              const steamid64 = new URL(url).hostname.replace('bot-', '');
              return of({ data: load(steamid64, params.cursor, url) });
            } catch (err) {
              return throwError(() => err);
            }
          },
        } as never,
        {} as never,
        {} as never,
        cache,
        cls,
      ),
      cache,
      new BotSelectorService(
        {
          getOrThrow: () => ({
            set: async (key: string, _: number, __: 'EX', seconds: number) =>
              limits.set(key, seconds * 1000),
            pttl: async (key: string) => limits.get(key) ?? -2,
            incr: async () => 1,
            del: async () => 1,
            hset: async () => 1,
            hgetall: async () => ({}),
          }),
        } as never,
        {
          getRunningBots: async () => running.map(bot),
          getFriendBots: async () => [],
          getBot: async (id: SteamID) => bot(id.getSteamID64()),
        } as never,
        cls,
        new ConfigService({
          rateLimits: { inventories: { backoff: 30000, maxBackoff: 60000 } },
        }),
      ),
      { publish: jest.fn() } as never,
      cls,
    );
    for (const level of ['log', 'warn', 'debug'] as const) {
      jest.spyOn(processor.logger, level).mockImplementation();
    }
    job = makeJob();
  });

  afterEach(() => jest.restoreAllMocks());

  it('saves the inventory after the last page with the time of the first page', async () => {
    running = [A, B];
    load
      .mockReturnValueOnce(page(['5', '4'], '4'))
      .mockReturnValueOnce(page(['3', '2'], '2'))
      .mockReturnValueOnce(page(['1'], null));

    await expectNextPage();
    now += 5000;
    await expectNextPage();
    await expect(inventory()).rejects.toThrow('Inventory not found');
    now += 5000;
    await run();

    expect(requests()).toEqual([
      [A, undefined],
      [A, '4'],
      [A, '2'],
    ]);
    expect(await inventory()).toEqual({
      assetids: ['5', '4', '3', '2', '1'],
      positions: [1, 2, 3, 4, 5],
      timestamp: START / 1000,
    });
    expect([...memory.hashes.keys()]).toEqual([`inventory:${OWNER}:440:2`]);
  });

  it('removes an item that was lost after its page loaded', async () => {
    load
      .mockReturnValueOnce(page(['3', '2'], '2'))
      .mockReturnValueOnce(page(['1'], null));

    await expectNextPage();
    now += 5000;
    await cache.updateInventory(
      { steamid64: OWNER, appid: 440, contextid: '2' },
      ['3'],
      [],
      'TRADE' as never,
    );
    now += 5000;
    await run();

    expect((await inventory()).assetids).toEqual(['2', '1']);
  });

  it('tries only the failed page again', async () => {
    load
      .mockReturnValueOnce(page(['2'], '2'))
      .mockImplementationOnce(() => {
        throw failed(500);
      })
      .mockReturnValueOnce(page(['1'], null));

    await expectNextPage();
    await expect(run()).rejects.toThrow('Failed');
    await run();

    expect(requests().map(([, cursor]) => cursor)).toEqual([
      undefined,
      '2',
      '2',
    ]);
    expect((await inventory()).assetids).toEqual(['2', '1']);
  });

  it('starts from the first page when Steam does not accept the cursor', async () => {
    load
      .mockReturnValueOnce(page(['2'], '2'))
      .mockImplementationOnce(() => {
        throw failed(410);
      })
      .mockReturnValueOnce(page(['1'], null));

    await expectNextPage();
    await expectNextPage();
    await run();

    expect(requests()[2]).toEqual([A, undefined]);
    expect((await inventory()).assetids).toEqual(['1']);
  });

  it('starts from the first page with another bot when the bot is offline', async () => {
    load
      .mockReturnValueOnce(page(['2'], '2'))
      .mockReturnValueOnce(page(['3'], '3'))
      .mockReturnValueOnce(page(['1'], null));

    await expectNextPage();
    running = [B];
    await expectNextPage();
    await run();

    expect(requests()).toEqual([
      [A, undefined],
      [B, undefined],
      [B, '3'],
    ]);
    expect((await inventory()).assetids).toEqual(['3', '1']);
  });

  it('starts with another bot when the bot keeps failing', async () => {
    running = [A, B];
    load.mockReturnValueOnce(page(['2'], '2')).mockImplementation((bot) => {
      if (bot === A) {
        throw failed(500);
      }
      return page(['1'], null);
    });

    await expectNextPage();
    for (let i = 0; i < 3; i++) {
      await expect(run()).rejects.toThrow('Failed');
    }
    await run();

    expect(requests().slice(3)).toEqual([
      [A, '2'],
      [B, undefined],
    ]);
  });

  it('waits for the same bot when it is rate limited', async () => {
    running = [A, B];
    load
      .mockReturnValueOnce(page(['2'], '2'))
      .mockImplementationOnce(() => {
        throw failed(429, { 'retry-after': '30' });
      })
      .mockReturnValueOnce(page(['1'], null));

    await expectNextPage();
    await expect(run()).rejects.toThrow('Failed');
    await expectNextPage();
    expect(load).toHaveBeenCalledTimes(2);
    limits.clear();
    await run();

    expect(requests()[2]).toEqual([A, '2']);
  });

  it('does not continue with the pages of another job', async () => {
    load
      .mockReturnValueOnce(page(['2'], '2'))
      .mockReturnValueOnce(page(['1'], null));

    await expectNextPage();
    now += 1000;
    job = makeJob();
    await run();

    expect(requests()[1]).toEqual([A, undefined]);
    expect((await inventory()).assetids).toEqual(['1']);
  });

  it('does not save a page when the earlier pages expired', async () => {
    job.data.retry = { maxTime: Number.MAX_SAFE_INTEGER };
    load
      .mockReturnValueOnce(page(['3'], '3'))
      .mockImplementationOnce(() => {
        now += INVENTORY_PAGES_EXPIRE_TIME * 1000;
        return page(['2'], '2');
      })
      .mockReturnValueOnce(page(['1'], null));

    await expectNextPage();
    await expectNextPage();
    await run();

    expect(requests()[2]).toEqual([A, undefined]);
  });

  it('keeps the pages when the chosen bot keeps failing', async () => {
    Object.assign(job.data, { bot: A });
    load.mockReturnValueOnce(page(['2'], '2')).mockImplementation(() => {
      throw failed(500);
    });

    await expectNextPage();
    for (let i = 0; i < 4; i++) {
      await expect(run()).rejects.toThrow('Failed');
    }

    expect(requests()[4]).toEqual([A, '2']);
  });

  it('only counts failures of the same page, and not rate limits', async () => {
    const fail = (status: number) => () => {
      throw failed(status);
    };
    load
      .mockReturnValueOnce(page(['3'], '3'))
      .mockImplementationOnce(fail(500))
      .mockImplementationOnce(fail(429))
      .mockImplementationOnce(fail(500))
      .mockReturnValueOnce(page(['2'], '2'))
      .mockImplementationOnce(fail(500))
      .mockReturnValueOnce(page(['1'], null));

    await expectNextPage();
    for (let i = 0; i < 3; i++) {
      await expect(run()).rejects.toThrow('Failed');
    }
    await expectNextPage();
    await expect(run()).rejects.toThrow('Failed');
    await run();

    expect((await inventory()).assetids).toEqual(['3', '2', '1']);
  });

  it('loads the whole inventory from a bot that can not load pages', async () => {
    load.mockImplementation((_bot, _cursor, url: string) => {
      if (url.endsWith('/page')) {
        throw failed(404);
      }
      return [item('2'), item('1')];
    });

    await run();

    expect((await inventory()).assetids).toEqual(['2', '1']);
  });
});
