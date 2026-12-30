import { ServiceUnavailableException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { EscrowController } from '../escrow/escrow.controller';
import { FriendsController } from '../friends/friends.controller';
import { NotificationsController } from '../notifications/notifications.controller';
import { TF2Controller } from '../tf2/tf2.controller';
import { SteamConnectedGuard } from './steam-connected.guard';

describe('SteamConnectedGuard', () => {
  const isReady = jest.fn();
  const guard = new SteamConnectedGuard({ isReady } as never);

  it('allows the request when the bot is ready', async () => {
    isReady.mockResolvedValue(true);

    await expect(guard.canActivate()).resolves.toBe(true);
  });

  it('responds with a 503 and the reason when the bot is not ready', async () => {
    isReady.mockResolvedValue('Bot is not connected to Steam');

    await expect(guard.canActivate()).rejects.toThrow(
      new ServiceUnavailableException('Bot is not connected to Steam'),
    );
  });

  it.each([
    EscrowController,
    FriendsController,
    NotificationsController,
    TF2Controller,
  ])('guards %p', (controller) => {
    expect(Reflect.getMetadata(GUARDS_METADATA, controller)).toEqual([
      SteamConnectedGuard,
    ]);
  });
});
