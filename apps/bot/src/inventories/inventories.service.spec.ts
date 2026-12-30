import SteamID from 'steamid';
import { InventoriesService } from './inventories.service';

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
    const result = service
      .getInventory(steamid, 440, 2)
      .catch((err) => err.message);
    await jest.advanceTimersByTimeAsync(1000);
    return result;
  }

  it('answers without a request while Steam rate limits us', async () => {
    failWith('HTTP error 429');
    await expect(get()).resolves.toBe('Steam returned HTTP error 429');

    await expect(get()).resolves.toMatch(/^Inventory requests are backing off/);
    expect(fetch).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(30000);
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

  it('retries soon after another error', async () => {
    failWith('Malformed response');
    await get();

    succeed();
    await expect(get()).resolves.toEqual([]);
  });
});
