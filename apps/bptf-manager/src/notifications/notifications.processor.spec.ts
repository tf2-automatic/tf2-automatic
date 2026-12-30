import { NotFoundException } from '@nestjs/common';
import { Job, UnrecoverableError } from 'bullmq';
import { AsyncLocalStorage } from 'async_hooks';
import { ClsService } from 'nestjs-cls';
import { NotificationsProcessor } from './notifications.processor';

describe('NotificationsProcessor', () => {
  it('does not retry when the account has no token', async () => {
    const rateLimitsService = { scheduleOrDelay: jest.fn() };

    const processor = new NotificationsProcessor(
      {} as never,
      {
        getToken: jest
          .fn()
          .mockRejectedValue(new NotFoundException('Token not found')),
      } as never,
      rateLimitsService as never,
      new ClsService(new AsyncLocalStorage()),
    );

    await expect(
      processor.process({
        name: 'fetch',
        data: { steamid64: '76561198120070906' },
        attemptsMade: 0,
      } as Job),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(rateLimitsService.scheduleOrDelay).not.toHaveBeenCalled();
  });
});
