import SteamID from 'steamid';
import { InventoriesService } from './inventories.service';
import { RateLimitException } from '../common/exceptions/rate-limit.exception';

describe('InventoriesService', () => {
  const steamid = new SteamID('76561198120070906');

  let fetch: jest.Mock;
  let service: InventoriesService;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Math, 'random').mockReturnValue(0);

    fetch = jest.fn();
    service = new InventoriesService({
      getManager: () => ({
        getUserInventoryContents: (...args: unknown[]) =>
          fetch(args[args.length - 1]),
      }),
      getSteamID64: () => '76561198000000001',
    } as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const failWith = (message: string) =>
    fetch.mockImplementationOnce((cb) => cb(new Error(message)));
  const succeed = () => fetch.mockImplementationOnce((cb) => cb(null, []));

  async function get(): Promise<unknown> {
    const result = service.getInventory(steamid, 440, 2).catch((err) => err);
    await jest.advanceTimersByTimeAsync(1000);
    return result;
  }

  it('answers without a request while Steam rate limits us', async () => {
    failWith('HTTP error 429');
    await expect(get()).resolves.toEqual(
      new RateLimitException('Steam returned HTTP error 429', 30000),
    );

    // Refuses until the end of the 30 seconds
    await jest.advanceTimersByTimeAsync(27000);
    const refused = await get();
    expect(refused).toBeInstanceOf(RateLimitException);
    expect(refused).toMatchObject({
      message: 'Backing off from loading inventories',
      retryAfter: 2,
    });
    expect(fetch).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(1000);
    succeed();
    await expect(get()).resolves.toEqual([]);
  });

  it('backs off for at most a minute', async () => {
    for (const wait of [30000, 60000, 60000]) {
      failWith('HTTP error 429');
      await get();
      await jest.advanceTimersByTimeAsync(wait);
    }

    succeed();
    await expect(get()).resolves.toEqual([]);
  });

  it('waits instead of refusing after another error', async () => {
    failWith('HTTP error 429');
    await get();
    await jest.advanceTimersByTimeAsync(30000);

    // The second failure in a row waits for 2 seconds
    failWith('Malformed response');
    await get();

    succeed();
    const result = service.getInventory(steamid, 440, 2);
    await jest.advanceTimersByTimeAsync(2000);
    await expect(result).resolves.toEqual([]);
  });
});
