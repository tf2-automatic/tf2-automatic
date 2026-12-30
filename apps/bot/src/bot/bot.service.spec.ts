import { BotService } from './bot.service';

type PreHttpRequest = (
  requestID: number,
  source: string,
  options: { url: string },
  continueRequest: () => void,
) => boolean | undefined;

describe('BotService', () => {
  let onPreHttpRequest: PreHttpRequest;
  let startTimer: jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers();
    startTimer = jest.fn();

    const service = new BotService(
      {} as never,
      { getOrThrow: () => ({ username: 'bot' }) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { startTimer } as never,
    );
    onPreHttpRequest = (
      service as unknown as {
        community: { onPreHttpRequest: PreHttpRequest };
      }
    ).community.onPreHttpRequest;
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('spaces the pages of an inventory', () => {
    const url = 'https://steamcommunity.com/inventory/76561198120070906/440/2';
    const pages = [jest.fn(), jest.fn(), jest.fn()];

    expect(onPreHttpRequest(1, '', { url }, pages[0])).toBeUndefined();
    expect(onPreHttpRequest(2, '', { url }, pages[1])).toBe(true);
    expect(onPreHttpRequest(3, '', { url }, pages[2])).toBe(true);

    const started = () => pages.map((page) => page.mock.calls.length);
    expect(started()).toEqual([1, 0, 0]);
    expect(startTimer).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(1000);
    expect(started()).toEqual([1, 1, 0]);

    jest.advanceTimersByTime(1000);
    expect(started()).toEqual([1, 1, 1]);
  });

  it('does not delay other requests', () => {
    const url = 'https://steamcommunity.com/tradeoffer/new/';
    const requests = [jest.fn(), jest.fn()];

    requests.forEach((request, i) => onPreHttpRequest(i, '', { url }, request));

    requests.forEach((request) => expect(request).toHaveBeenCalledTimes(1));
  });
});
