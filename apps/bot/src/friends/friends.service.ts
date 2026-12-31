import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import SteamUser from 'steam-user';
import SteamID from 'steamid';
import {
  FriendMessageEvent,
  FriendRelationshipEvent,
  Friends,
  FriendTypingEvent,
  FRIEND_MESSAGE_EVENT,
  FRIEND_RELATIONSHIP_EVENT,
  FRIEND_TYPING_EVENT,
  SendFriendMessageResponse,
  Friend,
} from '@tf2-automatic/bot-data';
import { BotService } from '../bot/bot.service';
import { EventsService } from '../events/events.service';
import { waitForEvent } from '@tf2-automatic/utils';
import { Gauge } from '@prometheus-io/client';
import { InjectMetric } from '@willsoto/nestjs-prometheus';

@Injectable()
export class FriendsService {
  private readonly logger = new Logger(FriendsService.name);

  private readonly client = this.botService.getClient();

  private friendsLoaded = false;

  constructor(
    private readonly botService: BotService,
    private readonly eventsService: EventsService,
    @InjectMetric('bot_friend_relationships')
    private readonly friendRelationships: Gauge<'relationship'>,
  ) {
    this.client.on('friendsList', () => {
      this.friendsLoaded = true;
      this.updateFriendRelationsMetric();
    });

    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore
    this.client.on(
      'friendRelationship',
      (steamID, relationship, oldRelationship) => {
        this.updateFriendRelationsMetric();

        this.eventsService
          .publish(FRIEND_RELATIONSHIP_EVENT, {
            steamid64: steamID.getSteamID64(),
            relationship,
            oldRelationship,
          } as FriendRelationshipEvent['data'])
          .catch(() => {
            // Ignore error
          });
      },
    );

    this.client.chat.on('friendTyping', (message) => {
      this.eventsService
        .publish(FRIEND_TYPING_EVENT, {
          steamid64: message.steamid_friend.getSteamID64(),
          timestamp: Math.floor(message.server_timestamp.getTime() / 1000),
          ordinal: message.ordinal,
        } as FriendTypingEvent['data'])
        .catch(() => {
          // Ignore error
        });
    });

    this.client.chat.on('friendMessage', (message) => {
      this.eventsService
        .publish(FRIEND_MESSAGE_EVENT, {
          steamid64: message.steamid_friend.getSteamID64(),
          timestamp: Math.floor(message.server_timestamp.getTime() / 1000),
          ordinal: message.ordinal,
          message: message.message,
        } as FriendMessageEvent['data'])
        .catch(() => {
          // Ignore error
        });
    });
  }

  @OnEvent('bot.disconnected')
  handleBotDisconnected(): void {
    this.friendsLoaded = false;
  }

  // The list is empty after a login until Steam sends it
  private getRelationships(): SteamUser['myFriends'] {
    if (!this.friendsLoaded) {
      throw new ServiceUnavailableException('Friends list not loaded');
    }

    return this.client.myFriends;
  }

  private updateFriendRelationsMetric() {
    const relations = Object.values(this.client.myFriends);

    this.friendRelationships.set(
      {
        relationship: 'friends',
      },
      relations.filter((r) => r === SteamUser.EFriendRelationship.Friend)
        .length,
    );
    this.friendRelationships.set(
      {
        relationship: 'invited',
      },
      relations.filter(
        (r) => r === SteamUser.EFriendRelationship.RequestInitiator,
      ).length,
    );
    this.friendRelationships.set(
      {
        relationship: 'invitedUs',
      },
      relations.filter(
        (r) => r === SteamUser.EFriendRelationship.RequestRecipient,
      ).length,
    );
    this.friendRelationships.set(
      {
        relationship: 'blocked',
      },
      relations.filter((r) => r === SteamUser.EFriendRelationship.Blocked)
        .length,
    );
  }

  async getFriends(): Promise<Friends> {
    const relationships = this.getRelationships();

    return Object.keys(relationships).map((steamid64) => {
      const relationship = relationships[steamid64];

      return {
        steamid64,
        relationship,
      };
    });
  }

  async getFriend(steamid: SteamID): Promise<Friend> {
    const relationship = this.getRelationships()[steamid.getSteamID64()];

    return {
      steamid64: steamid.getSteamID64(),
      relationship,
    };
  }

  addFriend(steamid: SteamID): Promise<boolean> {
    this.logger.debug(`Adding friend ${steamid.getSteamID64()}...`);

    return new Promise<boolean>((resolve, reject) => {
      this.client.addFriend(steamid, (err) => {
        if (err) {
          if (err.message === 'DuplicateName') {
            // Already friends
            return resolve(false);
          }

          return reject(err);
        }

        return resolve(true);
      });
    })
      .then((added) => {
        if (added) {
          this.logger.debug(`Added friend ${steamid.getSteamID64()}`);
        } else {
          this.logger.debug(`Already friends with ${steamid.getSteamID64()}`);
        }
        return added;
      })
      .catch((err) => {
        this.logger.error('Error adding friend: ' + err.message);
        throw err;
      });
  }

  async deleteFriend(steamid: SteamID): Promise<void> {
    const steamid64 = steamid.getSteamID64();
    this.logger.debug(`Deleting friend ${steamid64}...`);

    const { None, Blocked, Ignored, IgnoredFriend } =
      SteamUser.EFriendRelationship;
    const relationship = this.getRelationships()[steamid64];

    if (relationship === Ignored || relationship === IgnoredFriend) {
      throw new BadRequestException('Account is blocked, unblock it instead');
    }

    // Not a friend, nothing to delete
    let removed: Promise<unknown> = Promise.resolve();

    // Blocked means that the bot declined a friend request, not that it blocked the account
    if (relationship !== undefined && relationship !== Blocked) {
      // Register before removing so the event can't be missed
      removed = waitForEvent(this.client, 'friendRelationship#' + steamid64, {
        filter: (_sid, newRelationship) =>
          newRelationship === None || newRelationship === Blocked,
        timeout: 5000,
        timeoutError: 'Timeout',
      });
      this.client.removeFriend(steamid);
    }

    return removed
      .then(() => {
        this.logger.debug(`Deleted friend ${steamid64}`);
      })
      .catch((err) => {
        this.logger.error('Error deleting friend: ' + err.message);
        throw err;
      });
  }

  isFriend(steamid: SteamID): Promise<boolean> {
    return this.getFriend(steamid).then(
      (friend) => friend.relationship === SteamUser.EFriendRelationship.Friend,
    );
  }

  blockUser(steamid: SteamID): Promise<void> {
    return new Promise((resolve, reject) => {
      this.client.blockUser(steamid, (err) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });
  }

  unblockUser(steamid: SteamID): Promise<void> {
    return new Promise((resolve, reject) => {
      this.client.unblockUser(steamid, (err) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });
  }

  sendFriendMessage(
    steamid: SteamID,
    message: string,
  ): Promise<SendFriendMessageResponse> {
    return this.client.chat
      .sendFriendMessage(steamid, message)
      .then((result) => {
        return {
          modified_message: result.modified_message,
          server_timestamp: Math.floor(
            result.server_timestamp.getTime() / 1000,
          ),
          ordinal: result.ordinal,
        };
      });
  }

  sendFriendTyping(steamid: SteamID): Promise<void> {
    return this.client.chat.sendFriendTyping(steamid).then(() => undefined);
  }
}
