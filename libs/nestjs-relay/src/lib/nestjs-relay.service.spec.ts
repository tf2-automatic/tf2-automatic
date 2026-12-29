import EventEmitter from 'node:events';
import { Logger } from '@nestjs/common';
import { RelayService } from './nestjs-relay.service';

const mockLeader = Object.assign(new EventEmitter(), {
  elect: jest.fn(),
  isLeader: jest.fn(),
  shutdown: jest.fn(),
});

jest.mock('ts-safe-redis-leader', () => ({
  SafeRedisLeader: jest.fn(() => mockLeader),
}));

const mockSubscriber = Object.assign(new EventEmitter(), {
  subscribe: jest.fn(),
  quit: jest.fn(),
});

jest.mock('ioredis', () => ({
  Redis: jest.fn(() => mockSubscriber),
}));

describe('RelayService', () => {
  const redis = { lindexBuffer: jest.fn() };
  let service: RelayService;

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();

    mockLeader.removeAllListeners();
    mockSubscriber.removeAllListeners();
    mockSubscriber.subscribe.mockReset();
    mockLeader.elect.mockReset().mockResolvedValue(undefined);
    mockLeader.isLeader.mockReset().mockResolvedValue(true);
    redis.lindexBuffer.mockReset().mockResolvedValue(null);

    service = new RelayService(
      { getExchange: () => 'test' } as never,
      { getOrThrow: () => redis } as never,
      { redis: {}, relay: { leaderRenewTimeout: 10000 } } as never,
      {} as never,
    );
    await service.onApplicationBootstrap();
  });

  afterEach(async () => {
    await service.onModuleDestroy();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('reads the outbox right away when an event is added', async () => {
    mockLeader.emit('elected');
    await jest.advanceTimersByTimeAsync(0);
    expect(redis.lindexBuffer).toHaveBeenCalledTimes(1);

    const [channel] = mockSubscriber.subscribe.mock.calls[0];
    mockSubscriber.emit('message', channel, '');
    await jest.advanceTimersByTimeAsync(0);
    expect(redis.lindexBuffer).toHaveBeenCalledTimes(2);
  });

  it('keeps reading the outbox after a Redis error', async () => {
    mockLeader.isLeader.mockRejectedValueOnce(new Error('Redis is down'));

    mockLeader.emit('elected');
    await jest.advanceTimersByTimeAsync(0);
    expect(redis.lindexBuffer).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1000);
    expect(redis.lindexBuffer).toHaveBeenCalledTimes(1);
  });

  it('restarts the election after a leader error', async () => {
    mockLeader.emit('error', new Error('Redis is down'));
    expect(mockLeader.elect).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(10000);
    expect(mockLeader.elect).toHaveBeenCalledTimes(2);
  });

  it('does not restart the election after shutdown', async () => {
    mockLeader.emit('error', new Error('Redis is down'));
    await service.onModuleDestroy();

    await jest.advanceTimersByTimeAsync(10000);
    expect(mockLeader.elect).toHaveBeenCalledTimes(1);
  });
});
