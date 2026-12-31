import { AxiosError, AxiosHeaders } from 'axios';
import { DelayedError } from 'bullmq';
import { AsyncLocalStorage } from 'async_hooks';
import { ClsService } from 'nestjs-cls';
import { EscrowProcessor } from '../escrow/escrow.processor';
import { InventoriesProcessor } from '../inventories/inventories.processor';
import { BotSelectorService } from './bot-selector.service';

const A = '76561198000000001';
const B = '76561198000000002';

function rateLimited(headers: Record<string, string>) {
  const err = new AxiosError('Request failed');
  err.response = {
    status: 429,
    statusText: 'Too Many Requests',
    data: { message: 'Slow down', statusCode: 429 },
    headers,
    config: { headers: new AxiosHeaders() },
  };
  return err;
}

describe('BotSelectorService', () => {
  let running: string[];
  let limits: Map<string, number>;
  let selector: BotSelectorService;
  let cls: ClsService;

  const request = jest.fn();
  const publish = jest.fn();
  const moveToDelayed = jest.fn();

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
        options: { steamid64: B, appid: 440, contextid: '2' },
      },
    }) as never;

  const usedBots = () => request.mock.calls.map(([bot]) => bot.steamid64);

  beforeEach(() => {
    jest.clearAllMocks();
    request.mockReset().mockResolvedValue([]);
    running = [A, B];
    limits = new Map();
    cls = new ClsService(new AsyncLocalStorage());
    selector = new BotSelectorService(
      {
        getOrThrow: () => ({
          set: async (key: string, _: number, __: 'EX', seconds: number) =>
            limits.set(key, seconds * 1000),
          pttl: async (key: string) => limits.get(key) ?? -2,
        }),
      } as never,
      {
        getRunningBots: async () => running.map((steamid64) => ({ steamid64 })),
        getBot: async (id: { getSteamID64(): string }) => ({
          steamid64: id.getSteamID64(),
        }),
      } as never,
      cls,
    );
  });

  describe.each([
    [
      'inventories',
      () =>
        new InventoriesProcessor(
          { getInventoryFromBot: request, saveInventory: jest.fn() } as never,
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

      // The bot is random, so try many times
      for (let i = 0; i < 10; i++) {
        await run();
      }

      expect(usedBots()).toEqual([A, ...Array(10).fill(B)]);
    });

    it('waits for the first limit to end when all bots are rate limited', async () => {
      await limit(A, 50);
      await limit(B, 20);
      publish.mockClear();
      const before = Date.now();

      await expect(run()).rejects.toBeInstanceOf(DelayedError);

      const delay = moveToDelayed.mock.calls[0][0] - before;
      expect(delay).toBeGreaterThanOrEqual(20000);
      expect(delay).toBeLessThan(25000);
      expect(usedBots()).toEqual([A, B]);
      expect(publish).not.toHaveBeenCalled();
    });

    it('waits for the chosen bot even if another one is available', async () => {
      await limit(A, 30);

      await expect(run(A)).rejects.toBeInstanceOf(DelayedError);
      expect(usedBots()).toEqual([A]);
    });

    it('fails without running bots', async () => {
      running = [];
      await expect(run()).rejects.toThrow('No bots available');
    });
  });

  it('limits a bot only for the same kind of job', async () => {
    running = [A];
    await cls.run(async () => {
      cls.set('bot', A);
      await selector.handleError(
        makeJob('escrow', 'load'),
        rateLimited({ 'retry-after': '30' }),
      );
    });

    await expect(
      selector.selectBot(makeJob('escrow', 'load')),
    ).rejects.toMatchObject({ delay: 30000 });
    for (const [queue, type] of [
      ['inventories', 'load'],
      ['escrow', 'other'],
    ]) {
      await expect(
        selector.selectBot(makeJob(queue, type)),
      ).resolves.toMatchObject({ steamid64: A });
    }
  });
});
