import { AxiosError } from 'axios';
import { botAttemptErrorHandler, selectBot } from './select-bot';

const bot = (steamid64: string, rateLimitGroup: string | null = null) =>
  ({ steamid64, rateLimitGroup }) as never;

const job = (botsAttempted?: Record<string, number>) =>
  ({ data: { state: { botsAttempted } } }) as never;

describe('selectBot', () => {
  it('selects another group on a retry, even if it was used later', () => {
    const bots = [bot('a', 'x'), bot('b', 'x'), bot('c', 'y')];

    expect(selectBot(job({ a: 1 }), bots, { a: '1', c: '2' })).toMatchObject({
      steamid64: 'c',
    });
  });

  it('selects the bot with the fewest attempts in a group', () => {
    const bots = [bot('a', 'x'), bot('b', 'x')];

    expect(selectBot(job({ a: 1 }), bots, { a: '1', b: '2' })).toMatchObject({
      steamid64: 'b',
    });
  });

  it('puts bots without a group in the same group', () => {
    // Bots that were saved before the group existed do not have the field
    const old = { steamid64: 'b' } as never;
    const bots = [bot('a'), old, bot('c', 'x')];

    expect(selectBot(job(), bots, { a: '3', c: '2' })).toMatchObject({
      steamid64: 'c',
    });
  });
});

describe('botAttemptErrorHandler', () => {
  it('counts an attempt when the bot does not respond', async () => {
    const data = { state: {} };
    await botAttemptErrorHandler(
      { get: () => bot('a') } as never,
      new AxiosError('connect ECONNREFUSED'),
      { data, updateData: jest.fn().mockResolvedValue(undefined) } as never,
    );

    expect(data.state).toEqual({ botsAttempted: { a: 1 } });
  });
});
