import { AxiosError, AxiosHeaders } from 'axios';
import { DelayedError } from 'bullmq';
import { AsyncLocalStorage } from 'async_hooks';
import { ClsService } from 'nestjs-cls';
import { InventoriesProcessor } from './inventories.processor';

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

describe('InventoriesProcessor', () => {
  let limits: Record<string, number>;
  let running: string[];
  let processor: InventoriesProcessor;
  const inventories = {
    getInventoryFromBot: jest.fn(),
    saveInventory: jest.fn(),
    saveRateLimit: jest.fn(async (bot: string, seconds: number) => {
      limits[bot] = seconds * 1000;
    }),
    getRateLimit: async (bot: string) => limits[bot] ?? 0,
  };
  const publish = jest.fn();
  const moveToDelayed = jest.fn();

  const job = (bot?: string) =>
    ({
      id: '1',
      timestamp: Date.now(),
      attemptsMade: 0,
      updateData: jest.fn().mockResolvedValue(undefined),
      moveToDelayed,
      data: {
        bot,
        metadata: {},
        state: {},
        options: { steamid64: B, appid: 440, contextid: '2' },
      },
    }) as never;

  const usedBots = () =>
    inventories.getInventoryFromBot.mock.calls.map(([bot]) => bot.steamid64);

  beforeEach(() => {
    jest.clearAllMocks();
    limits = {};
    running = [A, B];
    inventories.getInventoryFromBot.mockReset().mockResolvedValue([]);
    processor = new InventoriesProcessor(
      inventories as never,
      {
        getRunningBots: async () => running.map((steamid64) => ({ steamid64 })),
        getBot: async (id: { getSteamID64(): string }) => ({
          steamid64: id.getSteamID64(),
        }),
      } as never,
      { publish } as never,
      new ClsService(new AsyncLocalStorage()),
    );
    jest.spyOn(processor.logger, 'warn').mockImplementation();
    jest.spyOn(processor.logger, 'log').mockImplementation();
  });

  it('uses another bot when one is rate limited', async () => {
    inventories.getInventoryFromBot.mockRejectedValueOnce(
      rateLimited({ 'retry-after': '30' }),
    );

    await expect(processor.process(job(), 'token')).rejects.toThrow(
      'Slow down',
    );
    // New jobs have not tried any bot, so only the limit can exclude it
    for (let i = 0; i < 10; i++) {
      await processor.process(job(), 'token');
    }

    const [limited, ...others] = usedBots();
    expect(inventories.saveRateLimit).toHaveBeenCalledWith(limited, 30);
    expect(others).toHaveLength(10);
    expect(others).not.toContain(limited);
  });

  it('waits for the first limit to end when all bots are rate limited', async () => {
    limits = { [A]: 50000, [B]: 20000 };
    const before = Date.now();

    await expect(processor.process(job(), 'token')).rejects.toBeInstanceOf(
      DelayedError,
    );

    const delay = moveToDelayed.mock.calls[0][0] - before;
    expect(delay).toBeGreaterThanOrEqual(20000);
    expect(delay).toBeLessThan(25000);
    expect(usedBots()).toEqual([]);
    expect(publish).not.toHaveBeenCalled();
  });

  it('waits for the chosen bot even if another one is available', async () => {
    limits = { [A]: 50000 };

    await expect(processor.process(job(A), 'token')).rejects.toBeInstanceOf(
      DelayedError,
    );
    expect(usedBots()).toEqual([]);
  });

  it('does not limit a bot without a valid Retry-After', async () => {
    for (const headers of [{}, { 'retry-after': 'soon' }]) {
      inventories.getInventoryFromBot.mockRejectedValueOnce(
        rateLimited(headers as Record<string, string>),
      );
      await expect(processor.process(job(), 'token')).rejects.toThrow();
    }

    expect(inventories.saveRateLimit).not.toHaveBeenCalled();
  });

  it('fails without running bots', async () => {
    running = [];
    await expect(processor.process(job(), 'token')).rejects.toThrow(
      'No bots available',
    );
  });
});
