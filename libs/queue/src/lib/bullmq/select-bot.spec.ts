import { selectBot } from './select-bot';

const bot = (steamid64: string, rateLimitGroup: string | null = null) =>
  ({ steamid64, rateLimitGroup }) as never;

const job = (botsAttempted?: Record<string, number>) =>
  ({ data: { state: { botsAttempted } } }) as never;

describe('selectBot', () => {
  it('selects the least recently used group, then the least recently used bot in it', () => {
    const bots = [bot('a', 'x'), bot('1', 'y'), bot('2', 'y'), bot('3', 'y')];

    expect(selectBot(job(), bots, { a: '3', 1: '1', 2: '2' })).toMatchObject({
      steamid64: '3',
    });
  });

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

  it('does not mix up a group with a bot that has the same name', () => {
    const bots = [bot('a'), bot('b', 'a'), bot('c')];

    expect(selectBot(job(), bots, { a: '1', b: '3', c: '2' })).toMatchObject({
      steamid64: 'a',
    });
  });
});
