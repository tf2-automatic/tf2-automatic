import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EventEmitter } from 'events';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { getToken } from '@willsoto/nestjs-prometheus';
import SteamID from 'steamid';
import SteamUser from 'steam-user';
import { BotService } from '../bot/bot.service';
import { EventsService } from '../events/events.service';
import { FriendsService } from './friends.service';

describe('FriendsService', () => {
  const target = new SteamID('76561198000000001');
  const other = new SteamID('76561198000000002');
  const None = SteamUser.EFriendRelationship.None;
  const Friend = SteamUser.EFriendRelationship.Friend;
  const { Blocked, RequestRecipient, Ignored, IgnoredFriend } =
    SteamUser.EFriendRelationship;

  let client: EventEmitter & {
    myFriends: Record<string, number>;
    removeFriend: jest.Mock;
    chat: EventEmitter;
  };
  let service: FriendsService;

  // Mimic steam-user, which emits a global and a per-user event
  const emit = (sid: SteamID, rel: number) => {
    client.emit('friendRelationship', sid, rel);
    client.emit('friendRelationship#' + sid.getSteamID64(), sid, rel);
  };

  beforeEach(() => {
    jest.useFakeTimers();
    client = Object.assign(new EventEmitter(), {
      myFriends: { [target.getSteamID64()]: Friend },
      removeFriend: jest.fn(),
      chat: new EventEmitter(),
    });
    service = new FriendsService(
      { getClient: () => client } as never,
      { publish: jest.fn().mockResolvedValue(undefined) } as never,
      { set: jest.fn() } as never,
    );
    client.emit('friendsList');
  });

  afterEach(() => jest.useRealTimers());

  it('ignores unrelated relationship events', async () => {
    const promise = service.deleteFriend(target);
    emit(other, Friend);
    emit(target, None);
    await expect(promise).resolves.toBeUndefined();
  });

  it('resolves immediately when not a friend', async () => {
    client.myFriends = {};
    await expect(service.deleteFriend(target)).resolves.toBeUndefined();
    expect(client.removeFriend).not.toHaveBeenCalled();
  });

  it('resolves when Steam changes a declined request to blocked', async () => {
    client.myFriends = { [target.getSteamID64()]: RequestRecipient };
    const promise = service.deleteFriend(target);
    expect(client.removeFriend).toHaveBeenCalledWith(target);
    emit(target, Blocked);
    await expect(promise).resolves.toBeUndefined();
  });

  it('resolves immediately when the request is already declined', async () => {
    client.myFriends = { [target.getSteamID64()]: Blocked };
    await expect(service.deleteFriend(target)).resolves.toBeUndefined();
    expect(client.removeFriend).not.toHaveBeenCalled();
  });

  it.each([Ignored, IgnoredFriend])(
    'rejects when the account is blocked (relationship %i)',
    async (relationship) => {
      client.myFriends = { [target.getSteamID64()]: relationship };
      await expect(service.deleteFriend(target)).rejects.toEqual(
        new BadRequestException('Account is blocked, unblock it instead'),
      );
      expect(client.removeFriend).not.toHaveBeenCalled();
    },
  );

  it('rejects after 5s and removes the listener', async () => {
    const promise = service.deleteFriend(target);
    const assertion = expect(promise).rejects.toThrow('Timeout');
    jest.advanceTimersByTime(5000);
    await assertion;
    expect(
      client.listenerCount('friendRelationship#' + target.getSteamID64()),
    ).toBe(0);
  });

  describe('when the friends list is not loaded', () => {
    const error = new ServiceUnavailableException('Friends list not loaded');

    beforeEach(() => {
      client.myFriends = {};
      service.handleBotDisconnected();
    });

    it('rejects requests that need the list', async () => {
      await expect(service.getFriends()).rejects.toEqual(error);
      await expect(service.getFriend(target)).rejects.toEqual(error);
      await expect(service.isFriend(target)).rejects.toEqual(error);
      await expect(service.deleteFriend(target)).rejects.toEqual(error);
      expect(client.removeFriend).not.toHaveBeenCalled();
    });

    it('returns the list after it is loaded', async () => {
      client.myFriends = { [target.getSteamID64()]: Friend };
      client.emit('friendsList');

      await expect(service.getFriends()).resolves.toEqual([
        { steamid64: target.getSteamID64(), relationship: Friend },
      ]);
      await expect(service.isFriend(target)).resolves.toBe(true);
    });

    it('returns an empty list if the bot has no friends', async () => {
      client.emit('friendsList');

      await expect(service.getFriends()).resolves.toEqual([]);
    });
  });

  it('listens for bot.disconnected', async () => {
    const module = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        FriendsService,
        { provide: BotService, useValue: { getClient: () => client } },
        { provide: EventsService, useValue: {} },
        {
          provide: getToken('bot_friend_relationships'),
          useValue: { set: jest.fn() },
        },
      ],
    }).compile();
    await module.init();
    const friends = module.get(FriendsService);

    await expect(friends.getFriends()).rejects.toThrow(
      'Friends list not loaded',
    );
    client.emit('friendsList');
    await expect(friends.getFriends()).resolves.toHaveLength(1);

    module.get(EventEmitter2).emit('bot.disconnected');

    await expect(friends.getFriends()).rejects.toThrow(
      'Friends list not loaded',
    );
    await module.close();
  });
});
