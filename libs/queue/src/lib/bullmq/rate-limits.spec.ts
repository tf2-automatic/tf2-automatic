import { AxiosError, AxiosHeaders } from 'axios';
import { RateLimits } from './rate-limits';

function httpError(status: number, headers: Record<string, string>) {
  const err = new AxiosError('Request failed');
  err.response = {
    status,
    statusText: '',
    data: {},
    headers,
    config: { headers: new AxiosHeaders() },
  };
  return err;
}

describe('RateLimits', () => {
  const redis = {
    set: jest.fn(),
    pttl: jest.fn(),
    incr: jest.fn(),
    expire: jest.fn(),
    del: jest.fn(),
  };
  const rateLimits = new RateLimits(redis as never);

  beforeEach(() => jest.resetAllMocks());

  it.each([
    // 429s in a row, Retry-After, wait
    [1, 25, 30],
    [2, 25, 60],
    [1, 50, 50],
  ])(
    'after %i in a row with a header of %i, waits %i seconds',
    async (count, retryAfter, wait) => {
      redis.incr.mockResolvedValue(count);

      await rateLimits.saveFromError(
        'a',
        httpError(429, { 'retry-after': `${retryAfter}` }),
      );

      expect(redis.incr).toHaveBeenCalledWith('rate-limit-count:a');
      expect(redis.expire).toHaveBeenCalledWith('rate-limit-count:a', 600);
      expect(redis.set).toHaveBeenCalledWith('rate-limit:a', 1, 'EX', wait);
    },
  );

  it.each([
    ['a 429 without the header', httpError(429, {})],
    ['an invalid header', httpError(429, { 'retry-after': 'soon' })],
    ['a time of 0', httpError(429, { 'retry-after': '0' })],
    ['another status', httpError(503, { 'retry-after': '30' })],
    ['a request without a response', new AxiosError('Timeout')],
    ['another error', new Error('Boom')],
  ])('ignores %s', async (_, err) => {
    await rateLimits.saveFromError('a', err);

    expect(redis.set).not.toHaveBeenCalled();
    expect(redis.incr).not.toHaveBeenCalled();
  });

  it.each([
    [20000, 20000],
    // Redis responds with -2 if the key does not exist
    [-2, 0],
  ])('turns a ttl of %i into %i', async (ttl, remaining) => {
    redis.pttl.mockResolvedValue(ttl);

    await expect(rateLimits.getRemaining('a')).resolves.toBe(remaining);
    expect(redis.pttl).toHaveBeenCalledWith('rate-limit:a');
  });
});
