import { InventoryPage } from '@tf2-automatic/bot-data';
import SteamCommunity from 'steamcommunity';
import SteamID from 'steamid';
import { InventoriesService } from './inventories.service';
import { RateLimitException } from '../common/exceptions/rate-limit.exception';

describe('InventoriesService', () => {
  const steamid = new SteamID('76561198120070906');

  let fetch: jest.Mock;
  let httpRequest: jest.Mock;
  let service: InventoriesService;

  beforeEach(() => {
    jest.useFakeTimers();
    // Almost no jitter, but unique because Bottleneck uses it for job ids
    let calls = 0;
    jest.spyOn(Math, 'random').mockImplementation(() => ++calls * 1e-9);

    fetch = jest.fn();
    httpRequest = jest.fn();
    service = new InventoriesService({
      getManager: () => ({
        getUserInventoryContents: (...args: unknown[]) =>
          fetch(args[args.length - 1]),
      }),
      getCommunity: () => ({ httpRequest }),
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
      retryAfter: 3,
    });
    expect(fetch).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(2000);
    succeed();
    await expect(get()).resolves.toEqual([]);
  });

  it('refuses all requests at once', async () => {
    failWith('HTTP error 429');
    await get();

    // The timers are fake, so this only finishes if no request has to wait
    const errors = await Promise.all(
      Array.from({ length: 6 }, () =>
        service.getInventory(steamid, 440, 2).catch((err) => err),
      ),
    );
    for (const err of errors) {
      expect(err).toBeInstanceOf(RateLimitException);
    }
  });

  it('refuses requests that were already in the queue', async () => {
    failWith('HTTP error 429');
    const results = Promise.all(
      Array.from({ length: 2 }, () =>
        service.getInventory(steamid, 440, 2).catch((err) => err),
      ),
    );
    await jest.advanceTimersByTimeAsync(2000);

    await expect(results).resolves.toMatchObject([
      { message: 'Steam returned HTTP error 429' },
      { message: 'Backing off from loading inventories' },
    ]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('backs off for at most a minute', async () => {
    for (const wait of [30000, 60000, 60000]) {
      failWith('HTTP error 429');
      await expect(get()).resolves.toMatchObject({ retryAfter: wait / 1000 });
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
    await jest.advanceTimersByTimeAsync(900);
    expect(fetch).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(200);
    await expect(result).resolves.toEqual([]);
  });

  describe('getInventoryPage', () => {
    const answer = (
      err: Error | null,
      body: unknown = null,
      response: unknown = {},
    ) =>
      httpRequest.mockImplementationOnce((_uri, _options, cb) =>
        cb(err, response, body),
      );

    async function getPage(cursor?: string): Promise<unknown> {
      const result = service
        .getInventoryPage(steamid, 440, 2, cursor)
        .catch((err) => err);
      await jest.advanceTimersByTimeAsync(1000);
      return result;
    }

    const body = {
      success: 1,
      assets: [
        {
          appid: 440,
          contextid: '2',
          assetid: '11',
          classid: '1',
          amount: '1',
        },
        {
          appid: 440,
          contextid: '2',
          assetid: '10',
          classid: '2',
          instanceid: '5',
          amount: '1',
        },
      ],
      descriptions: [
        { classid: '1', instanceid: '0', name: 'Key', tradable: 1 },
        { classid: '2', instanceid: '5', name: 'Hat', tradable: 0 },
      ],
      asset_properties: [{ assetid: '10', asset_properties: [{ a: 1 }] }],
      more_items: 1,
      last_assetid: '10',
      total_inventory_count: 5,
    };

    it('returns the same items as steamcommunity', async () => {
      const community = new SteamCommunity();
      community.httpRequest = ((_options: unknown, cb: CallableFunction) =>
        Promise.resolve().then(() =>
          cb(null, {}, { ...body, more_items: 0 }),
        )) as never;
      const expected = await new Promise((resolve) =>
        community.getUserInventoryContents(
          steamid,
          440,
          '2',
          false,
          'english',
          (_err?: unknown, items?: unknown) => resolve(items),
        ),
      );

      answer(null, body);
      const page = (await getPage('12')) as InventoryPage;

      expect(page).toMatchObject({ cursor: '10', total: 5 });
      expect(JSON.parse(JSON.stringify(page.items))).toEqual(
        JSON.parse(JSON.stringify(expected)),
      );
      expect(page.items).toHaveLength(2);
      expect(httpRequest.mock.calls[0][1].qs).toEqual({
        l: 'english',
        count: 1000,
        start_assetid: '12',
      });
    });

    it('has no cursor on the last page and for an empty inventory', async () => {
      answer(null, { ...body, more_items: undefined });
      await expect(getPage()).resolves.toMatchObject({ cursor: null });

      answer(null, { success: 1, total_inventory_count: 0 });
      await expect(getPage()).resolves.toEqual({
        items: [],
        cursor: null,
        total: 0,
      });
    });

    it.each([
      ['a refused cursor', 'HTTP error 500', '10', 410],
      ['a private inventory', 'HTTP error 403', undefined, 401],
      ['another client error', 'HTTP error 400', undefined, 424],
    ])('has its own status for %s', async (_, message, cursor, status) => {
      answer(new Error(message));
      await expect(getPage(cursor)).resolves.toMatchObject({ status });
    });

    it('does not blame the cursor for an error on the first page', async () => {
      const err = new Error('HTTP error 500');
      answer(err);
      await expect(getPage()).resolves.toBe(err);
    });

    it('fails if the cursor does not move', async () => {
      answer(null, body);
      await expect(getPage('10')).resolves.toEqual(
        new Error('Malformed response'),
      );
    });

    it('shares the rate limit with the whole inventory', async () => {
      answer(new Error('HTTP error 429'), { error: 'Slow down' });
      await expect(getPage()).resolves.toBeInstanceOf(RateLimitException);
      await expect(get()).resolves.toBeInstanceOf(RateLimitException);
      expect(fetch).not.toHaveBeenCalled();
    });
  });
});
