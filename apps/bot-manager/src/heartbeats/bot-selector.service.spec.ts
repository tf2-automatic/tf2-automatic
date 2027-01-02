import { AxiosError, AxiosHeaders } from 'axios';
import { DelayedError } from 'bullmq';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AsyncLocalStorage } from 'async_hooks';
import { ClsService } from 'nestjs-cls';
import { EscrowProcessor } from '../escrow/escrow.processor';
import { InventoriesProcessor } from '../inventories/inventories.processor';
import { BotSelectorService } from './bot-selector.service';

const A = '76561198000000001';
const B = '76561198000000002';
const C = '76561198000000003';
const D = '76561198000000004';
const OWNER = '76561198000000005';

function failed(status: number, message: string, headers = {}) {
  const err = new AxiosError('Request failed');
  err.response = {
    status,
    statusText: '',
    data: { message, statusCode: status },
    headers,
    config: { headers: new AxiosHeaders() },
  };
  return err;
}

const rateLimited = (headers: Record<string, string>) =>
  failed(429, 'Slow down', headers);

describe('BotSelectorService', () => {
  let running: string[];
  let friends: string[];
  let friendsError: Error | null;
  let groups: Record<string, string>;
  let counts: Map<string, number>;
  let limits: Map<string, number>;
  let selector: BotSelectorService;
  let cls: ClsService;

  const request = jest.fn();
  const publish = jest.fn();
  const moveToDelayed = jest.fn();
  const getProgress = async () => null;
  const lastPage = { items: [], cursor: null, total: 0 };

  const makeJob = (queueName: string, type: string, bot?: string) =>
    ({
      id: '1',
      queueName,
      timestamp: Date.now(),
      attemptsMade: 0,
      updateData: jest.fn().mockResolvedValue(undefined),
      moveToDelayed,
      data: {
        type,
        bot,
        metadata: {},
        state: {},
        options: { steamid64: OWNER, appid: 440, contextid: '2' },
      },
    }) as never;

  const usedBots = () => request.mock.calls.map(([bot]) => bot.steamid64);

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    request.mockReset().mockResolvedValue(lastPage);
    running = [A, B];
    friends = [];
    friendsError = null;
    groups = { [A]: 'a', [B]: 'b' };
    limits = new Map();
    const lastUsed: Record<string, Record<string, string>> = {};
    counts = new Map();
    const bot = (steamid64: string) => ({
      steamid64,
      rateLimitGroup: groups[steamid64] ?? null,
    });
    cls = new ClsService(new AsyncLocalStorage());
    selector = new BotSelectorService(
      {
        getOrThrow: () => ({
          set: async (key: string, _: number, __: 'EX', seconds: number) =>
            limits.set(key, seconds * 1000),
          pttl: async (key: string) => limits.get(key) ?? -2,
          incr: async (key: string) => {
            counts.set(key, (counts.get(key) ?? 0) + 1);
            return counts.get(key);
          },
          del: async (key: string) => counts.delete(key),
          hset: async (key: string, field: string, value: number) => {
            lastUsed[key] = { ...lastUsed[key], [field]: `${value}` };
          },
          hgetall: async (key: string) => lastUsed[key] ?? {},
        }),
      } as never,
      {
        getRunningBots: async () => running.map(bot),
        getFriendBots: async (id: { getSteamID64(): string }) => {
          if (friendsError) {
            throw friendsError;
          }
          return id.getSteamID64() === OWNER ? friends.map(bot) : [];
        },
        getBot: async (id: { getSteamID64(): string }) =>
          bot(id.getSteamID64()),
      } as never,
      cls,
      new ConfigService({
        rateLimits: {
          inventories: { backoff: 30000, maxBackoff: 60000 },
          escrow: { backoff: 20000, maxBackoff: 50000 },
        },
      }),
    );
  });

  describe.each([
    [
      'inventories',
      () =>
        new InventoriesProcessor(
          { getInventoryPageFromBot: request } as never,
          { saveInventory: jest.fn(), getProgress } as never,
          selector,
          { publish } as never,
          cls,
        ),
    ],
    [
      'escrow',
      () =>
        new EscrowProcessor(
          { getEscrowFromBot: request, saveEscrow: jest.fn() } as never,
          selector,
          cls,
        ),
    ],
  ])('%s jobs', (queue, create) => {
    const run = (bot?: string) => {
      const processor = create();
      jest.spyOn(processor.logger, 'warn').mockImplementation();
      jest.spyOn(processor.logger, 'log').mockImplementation();
      return processor.process(makeJob(queue, 'load', bot), 'token');
    };

    const limit = (bot: string, seconds: number) => {
      request.mockRejectedValueOnce(
        rateLimited({ 'retry-after': `${seconds}` }),
      );
      return expect(run(bot)).rejects.toThrow('Slow down');
    };

    it('uses another bot when one is rate limited', async () => {
      await limit(A, 30);

      for (let i = 0; i < 10; i++) {
        await run();
      }

      expect(usedBots()).toEqual([A, ...Array(10).fill(B)]);
    });

    it('waits for the first limit to end when all bots are rate limited', async () => {
      await limit(A, 50);
      await limit(B, 40);
      publish.mockClear();
      const before = Date.now();

      await expect(run()).rejects.toBeInstanceOf(DelayedError);

      const delay = moveToDelayed.mock.calls[0][0] - before;
      expect(delay).toBeGreaterThanOrEqual(40000);
      expect(delay).toBeLessThan(45000);
      expect(usedBots()).toEqual([A, B]);
      expect(publish).not.toHaveBeenCalled();
    });

    it('waits for the chosen bot even if another one is available', async () => {
      await limit(A, 30);

      await expect(run(A)).rejects.toBeInstanceOf(DelayedError);
      expect(usedBots()).toEqual([A]);
    });

    it('takes turns between groups, then between the bots in a group', async () => {
      let now = 1;
      jest.spyOn(Date, 'now').mockImplementation(() => now++);
      running = [A, B, C, D];
      groups = { [B]: 'y', [C]: 'y', [D]: 'y' };

      for (let i = 0; i < 6; i++) {
        await run();
      }

      expect(usedBots()).toEqual([A, B, A, C, A, D]);
    });

    it('waits longer after a second 429 in the group, until a bot succeeds', async () => {
      groups = {};
      const waits: number[] = [];
      const limitAndSaveWait = async (bot: string) => {
        await limit(bot, 25);
        waits.push(limits.get(`rate-limit:${queue}:load:group:`) as number);
        limits.clear();
      };

      await limitAndSaveWait(A);
      await limitAndSaveWait(B);
      await run();
      await limitAndSaveWait(A);

      expect(waits).toEqual(
        queue === 'escrow' ? [20000, 40000, 20000] : [30000, 60000, 30000],
      );
    });

    it('skips a bot that asked for a longer wait than its group', async () => {
      groups = {};
      await limit(A, 50);
      limits.delete(`rate-limit:${queue}:load:group:`);

      await run();
      await run();

      expect(usedBots()).toEqual([A, B, B]);
    });

    it('finishes the job when the count can not be reset', async () => {
      jest.spyOn(counts, 'delete').mockImplementation(() => {
        throw new Error('Redis is down');
      });
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      await run();
      expect(warn).toHaveBeenCalledWith(
        'Failed to reset the rate limit: Redis is down',
      );
      expect(usedBots()).toHaveLength(1);
    });

    it('fails without running bots', async () => {
      running = [];
      await expect(run()).rejects.toThrow('No bots available');
    });
  });

  describe('private inventories', () => {
    const saveInventory = jest.fn();

    const run = (bot?: string) => {
      const processor = new InventoriesProcessor(
        { getInventoryPageFromBot: request } as never,
        { saveInventory, getProgress } as never,
        selector,
        { publish } as never,
        cls,
      );
      jest.spyOn(processor.logger, 'log').mockImplementation();
      jest.spyOn(processor.logger, 'warn').mockImplementation();
      return processor.process(makeJob('inventories', 'load', bot), 'token');
    };

    beforeEach(() => {
      saveInventory.mockReset().mockResolvedValue(undefined);
      // Only the friends can see the inventory
      request.mockImplementation(async (bot) => {
        if (!friends.includes(bot.steamid64)) {
          throw failed(401, 'Inventory is private');
        }
        return lastPage;
      });
    });

    it('starts with the first wait again after a private inventory', async () => {
      const key = 'rate-limit:inventories:load:group:a';
      const limitA = async () => {
        request.mockRejectedValueOnce(rateLimited({ 'retry-after': '30' }));
        await expect(run(A)).rejects.toThrow();
        const wait = limits.get(key);
        limits.clear();
        return wait;
      };

      expect(await limitA()).toBe(30000);
      expect(await limitA()).toBe(60000);
      await expect(run(A)).rejects.toThrow('Inventory is private');
      expect(await limitA()).toBe(30000);
    });

    it('tries a friend bot when another bot can not see the inventory', async () => {
      friends = [B];

      for (let i = 0; i < 20; i++) {
        await run();
      }

      expect(usedBots()).toContain(A);
      expect(saveInventory).toHaveBeenCalledTimes(20);
      for (const [, , , result] of saveInventory.mock.calls) {
        expect(result).toMatchObject({ error: null, bot: B });
      }
    });

    const expectPrivate = async (result: Promise<unknown>) => {
      await expect(result).rejects.toThrow();
      expect(request).toHaveBeenCalledTimes(1);
      expect(saveInventory).toHaveBeenCalledTimes(1);
      expect(saveInventory.mock.calls[0][3]).toMatchObject({
        error: { statusCode: 401, message: 'Inventory is private' },
        bot: usedBots()[0],
      });
    };

    it('fails without a friend bot', () => expectPrivate(run()));

    it('does not save an error when the friend check fails', async () => {
      friendsError = new Error('No response');

      await expect(run()).rejects.toThrow('No response');
      expect(saveInventory).not.toHaveBeenCalled();
    });

    it('limits the friend bot when it is the one that is rate limited', async () => {
      running = [A];
      friends = [B];
      request
        .mockRejectedValueOnce(failed(401, 'Inventory is private'))
        .mockRejectedValueOnce(rateLimited({ 'retry-after': '30' }));

      await expect(run()).rejects.toThrow('Slow down');
      expect(usedBots()).toEqual([A, B]);
      expect([...limits.keys()]).toEqual([
        'rate-limit:inventories:load:group:b',
        `rate-limit:inventories:load:bot:${B}`,
      ]);
    });

    it('does not try a friend bot after other errors', async () => {
      running = [A];
      friends = [B];
      request.mockRejectedValueOnce(failed(500, 'Steam is down'));

      await expect(run()).rejects.toThrow('Steam is down');
      expect(usedBots()).toEqual([A]);
    });

    it('does not try again when the bot is a friend', async () => {
      friends = [A, B];
      request.mockRejectedValue(failed(401, 'Inventory is private'));

      await expectPrivate(run());
    });

    it('only uses the chosen bot', async () => {
      friends = [B];

      await expect(run(A)).rejects.toThrow();
      expect(usedBots()).toEqual([A]);
    });

    it('waits when the friend bot is rate limited', async () => {
      friends = [B];
      running = [A];
      limits.set('rate-limit:inventories:load:group:b', 30000);

      await expect(run()).rejects.toBeInstanceOf(DelayedError);
      expect(usedBots()).toEqual([A]);
      expect(saveInventory).not.toHaveBeenCalled();
    });
  });

  it('keeps inventory jobs that wait for minutes', async () => {
    running = [A];
    limits.set('rate-limit:inventories:load:group:a', 240000);
    const processor = new InventoriesProcessor(
      {} as never,
      { getProgress } as never,
      selector,
      { publish } as never,
      cls,
    );
    jest.spyOn(processor.logger, 'warn').mockImplementation();

    await expect(
      processor.process(makeJob('inventories', 'load'), 'token'),
    ).rejects.toBeInstanceOf(DelayedError);
  });

  it('limits a bot only for the same kind of job', async () => {
    running = [A];
    await cls.run(async () => {
      const job = makeJob('escrow', 'load');
      await selector.selectBot(job);
      await selector.handleError(job, rateLimited({ 'retry-after': '30' }));
    });

    await expect(
      selector.selectBot(makeJob('escrow', 'load')),
    ).rejects.toMatchObject({ delay: 30000 });
    for (const [queue, type] of [
      ['inventories', 'load'],
      ['escrow', 'other'],
    ]) {
      await expect(
        cls.run(() => selector.selectBot(makeJob(queue, type))),
      ).resolves.toMatchObject({ steamid64: A });
    }
  });

  it.each<Record<string, string>>([
    { [A]: 'x', [B]: 'x' },
    // A and B have no group
    { [C]: 'x' },
  ])('limits the whole group with %j', async (value) => {
    groups = value;
    const select = (bot: string) =>
      cls.run(() => selector.selectBot(makeJob('inventories', 'load', bot)));

    await cls.run(async () => {
      const job = makeJob('inventories', 'load', A);
      await selector.selectBot(job);
      await selector.handleError(job, rateLimited({ 'retry-after': '30' }));
    });

    await expect(select(B)).rejects.toMatchObject({ delay: 30000 });
    await expect(select(C)).resolves.toMatchObject({ steamid64: C });
  });
});
