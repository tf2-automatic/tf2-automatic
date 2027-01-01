import { TradesService } from './trades.service';

const addJob = jest.fn();

jest.mock('@tf2-automatic/queue', () => ({
  ...jest.requireActual('@tf2-automatic/queue'),
  QueueManager: jest.fn(() => ({ addJob })),
  QueueManagerWithEvents: jest.fn(),
}));

describe('TradesService', () => {
  it('queues exchange details for each of our bots in the same trade', async () => {
    const subscribe = jest.fn();

    const service = new TradesService(
      {} as never,
      {} as never,
      {} as never,
      { getOrThrow: () => ({}) } as never,
      { subscribe } as never,
      {} as never,
    );

    await service.onApplicationBootstrap();
    const handler = subscribe.mock.calls[0][3];

    const offer = { id: '1', state: 3, tradeID: '2' };
    const bots = ['76561198120070906', '76561198253325712'];
    for (const steamid64 of bots) {
      await handler({ data: { offer }, metadata: { steamid64 } });
    }

    expect(addJob.mock.calls.map(([, , , options]) => options.bot)).toEqual(
      bots,
    );
    expect(new Set(addJob.mock.calls.map(([id]) => id)).size).toBe(2);
  });
});
