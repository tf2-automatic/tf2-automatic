import SteamID from 'steamid';
import { BotService } from './bot.service';

describe('BotService', () => {
  const steamid = new SteamID('76561198120070906');

  let service: BotService;
  let sent: { url: string; at: number }[];
  let endTimer: jest.Mock;
  let timed: number[];

  beforeEach(() => {
    jest.useFakeTimers({ now: 0 });
    sent = [];
    timed = [];
    endTimer = jest.fn();

    service = new BotService(
      {} as never,
      { getOrThrow: () => ({ username: 'test' }) } as never,
      { read: jest.fn().mockResolvedValue(null) } as never,
      {} as never,
      {} as never,
      {} as never,
      {
        startTimer: () => {
          timed.push(Date.now());
          return endTimer;
        },
      } as never,
    );

    // Every inventory has 3 pages, and no request reaches Steam
    Object.assign(service.getCommunity(), {
      request: async (
        options: { url: string; qs?: { start_assetid?: string } },
        callback: (err: null, response: object, body: object) => void,
      ) => {
        sent.push({ url: options.url, at: Date.now() });
        const page = Number(options.qs?.start_assetid ?? 0) + 1;
        await Promise.resolve();
        callback(
          null,
          { statusCode: 200 },
          {
            success: 1,
            assets: [{ assetid: `${page}`, classid: '1', instanceid: '0' }],
            descriptions: [{ classid: '1', instanceid: '0', tradable: 1 }],
            more_items: page < 3 ? 1 : undefined,
            last_assetid: `${page}`,
          },
        );
      },
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const sentAt = () => sent.map(({ at }) => at);

  it('spaces the pages of all inventories', async () => {
    const manager = service.getManager();
    manager.steamID = steamid;
    const own = jest.fn();
    const other = jest.fn();

    manager.getInventoryContents(440, 2, false, own);
    manager.getUserInventoryContents(steamid, 440, 2, false, other);
    await jest.advanceTimersByTimeAsync(10000);

    expect(own.mock.calls[0][1]).toHaveLength(3);
    expect(other.mock.calls[0][1]).toHaveLength(3);
    expect(sentAt()).toEqual([0, 1000, 2000, 3000, 4000, 5000]);
    // The duration does not include the wait
    expect(timed).toEqual(sentAt());
    expect(endTimer).toHaveBeenCalledTimes(6);
  });

  it('counts from the time that a late request was sent', async () => {
    const manager = service.getManager();
    manager.getUserInventoryContents(steamid, 440, 2, false, jest.fn());
    await jest.advanceTimersByTimeAsync(0);
    // The clock moves but the timer of the second page does not
    jest.setSystemTime(300);
    await jest.advanceTimersByTimeAsync(5000);

    expect(sentAt()).toEqual([0, 1300, 2300]);
  });

  it('does not wait if the last request was long ago', async () => {
    const manager = service.getManager();
    manager.getUserInventoryContents(steamid, 440, 2, false, jest.fn());
    await jest.advanceTimersByTimeAsync(5000);

    manager.getUserInventoryContents(steamid, 440, 2, false, jest.fn());
    expect(sentAt()).toEqual([0, 1000, 2000, 5000]);
  });

  it('does not delay requests to other urls', () => {
    service
      .getManager()
      .getUserInventoryContents(steamid, 440, 2, false, jest.fn());
    sent = [];

    for (const url of [
      'https://steamcommunity.com/tradeoffer/new',
      'https://steamcommunity.com/profiles/76561198120070906/inventory/',
    ]) {
      service.getCommunity().httpRequestGet(url, { json: true }, jest.fn());
    }

    expect(sentAt()).toEqual([0, 0]);
  });
});
