import { ServiceUnavailableException } from '@nestjs/common';
import { EventEmitter } from 'events';
import { TF2_LOST_EVENT } from '@tf2-automatic/bot-data';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { BotService } from '../bot/bot.service';
import { EventsService } from '../events/events.service';
import { TF2Service } from './tf2.service';

jest.mock('tf2', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { EventEmitter } = require('events');
  return {
    __esModule: true,
    default: class extends EventEmitter {
      backpack = [{ id: '1' }];
      useItem = jest.fn();
      deleteItem = jest.fn();
    },
  };
});

describe('TF2Service', () => {
  let service: TF2Service;
  let tf2: EventEmitter;
  let publish: jest.Mock;
  let client: EventEmitter;
  let bot: {
    getClient: () => EventEmitter;
    joinGame: jest.Mock;
    exitGame: jest.Mock;
    isGameWanted: jest.Mock;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    publish = jest.fn().mockResolvedValue(undefined);
    client = Object.assign(new EventEmitter(), { _playingAppIds: [440] });
    bot = {
      getClient: () => client,
      joinGame: jest.fn().mockReturnValue(true),
      exitGame: jest.fn(),
      isGameWanted: jest.fn().mockReturnValue(true),
    };
    service = new TF2Service(bot as never, { publish } as never);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tf2 = (service as any).tf2;
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it.each([
    ['deleteItem', 'processDeleteItem'],
    ['useItem', 'processUseItem'],
  ])('%s ignores itemRemoved(null) while pending', async (_, method) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const promise = (service as any)[method]('1') as Promise<void>;

    expect(() => tf2.emit('itemRemoved', null)).not.toThrow();
    tf2.emit('itemRemoved', { id: '1' });

    await expect(promise).resolves.toBeUndefined();
  });

  it('does not publish TF2_LOST_EVENT for a null item', () => {
    tf2.emit('itemRemoved', null);
    expect(publish).not.toHaveBeenCalled();

    tf2.emit('itemRemoved', { id: '1' });
    expect(publish).toHaveBeenCalledWith(TF2_LOST_EVENT, { id: '1' });
  });

  describe('outdated backpack', () => {
    beforeEach(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (tf2 as any).haveGCSession = true;
    });

    it.each<[string, () => void]>([
      ['the GC disconnects', () => tf2.emit('disconnectedFromGC')],
      ['Steam disconnects', () => service.handleBotDisconnected()],
      ['TF2 is closed', () => client.emit('appQuit', 440)],
    ])(
      'is not returned after %s until a new one loads',
      async (_, disconnect) => {
        await expect(service.getBackpack()).resolves.toEqual([{ id: '1' }]);

        disconnect();
        const backpack = service.getBackpack();
        await jest.advanceTimersByTimeAsync(0);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (tf2 as any).backpack = [{ id: '2' }];
        tf2.emit('backpackLoaded');

        await expect(backpack).resolves.toEqual([{ id: '2' }]);
      },
    );

    it('is still returned after another game is closed', async () => {
      client.emit('appQuit', 730);

      await expect(service.getBackpack()).resolves.toEqual([{ id: '1' }]);
    });

    it('listens for bot.disconnected', async () => {
      const module = await Test.createTestingModule({
        imports: [EventEmitterModule.forRoot()],
        providers: [
          TF2Service,
          { provide: BotService, useValue: bot },
          { provide: EventsService, useValue: { publish } },
        ],
      }).compile();
      await module.init();

      module.get(EventEmitter2).emit('bot.disconnected');

      const assertion = expect(
        module.get(TF2Service).getBackpack(),
      ).rejects.toThrow(ServiceUnavailableException);
      await jest.advanceTimersByTimeAsync(10000);
      await assertion;
      await module.close();
    });

    it('reconnects to the GC if the new backpack does not load', async () => {
      service.handleBotDisconnected();
      const assertion = expect(service.deleteItem('1')).rejects.toThrow(
        'Timed out waiting for event',
      );
      await jest.advanceTimersByTimeAsync(10000);
      await assertion;
      expect(bot.exitGame).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(10000);
      expect(bot.exitGame).toHaveBeenCalledWith(440);

      tf2.emit('backpackLoaded');
      await expect(service.getBackpack()).resolves.toEqual([{ id: '1' }]);
    });

    it('makes tasks wait for the new backpack', async () => {
      service.handleBotDisconnected();
      const deleted = service.deleteItem('1');
      await jest.advanceTimersByTimeAsync(0);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((tf2 as any).deleteItem).not.toHaveBeenCalled();

      tf2.emit('backpackLoaded');
      await jest.advanceTimersByTimeAsync(0);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((tf2 as any).deleteItem).toHaveBeenCalledWith('1');

      tf2.emit('itemRemoved', { id: '1' });
      await expect(deleted).resolves.toBeUndefined();
    });

    it('is returned during a refresh, but not after the refresh fails', async () => {
      bot.exitGame.mockImplementation(() => client.emit('appQuit', 440));

      tf2.emit('itemAcquired', { id: '2' });
      await jest.advanceTimersByTimeAsync(10000);
      expect(bot.exitGame).toHaveBeenCalledWith(440);
      await expect(service.getBackpack()).resolves.toEqual([{ id: '1' }]);

      await jest.advanceTimersByTimeAsync(10000);
      const assertion = expect(service.getBackpack()).rejects.toThrow(
        'Backpack not loaded',
      );
      await jest.advanceTimersByTimeAsync(10000);
      await assertion;
    });
  });

  describe('without a GC session', () => {
    /* eslint-disable @typescript-eslint/no-explicit-any */
    beforeEach(() => {
      (tf2 as any).haveGCSession = false;
      (tf2 as any).backpack = undefined;
      bot.joinGame.mockClear();
    });

    const connect = () => {
      (tf2 as any).haveGCSession = true;
      tf2.emit('connectedToGC');
    };

    const loadBackpack = () => {
      (tf2 as any).backpack = [{ id: '1' }];
      tf2.emit('backpackLoaded');
    };

    it('joins TF2 again even if it is in the games played', async () => {
      const connected = service.connectToGC();
      expect(bot.joinGame).toHaveBeenCalledWith(440);

      connect();
      await expect(connected).resolves.toBeUndefined();
    });

    it('joins TF2 if there is a session but TF2 is not played', async () => {
      (tf2 as any).haveGCSession = true;
      (client as any)._playingAppIds = [];

      await service.connectToGC();
      expect(bot.joinGame).toHaveBeenCalledWith(440);
    });

    it('does not join for the backpack if TF2 was removed', async () => {
      bot.isGameWanted.mockReturnValue(false);

      await expect(service.getBackpack()).rejects.toThrow('Not playing TF2');
      expect(bot.joinGame).not.toHaveBeenCalled();
    });

    it('does not join if TF2 is removed while the request is queued', async () => {
      connect();
      loadBackpack();
      const deleted = service.deleteItem('1');
      await jest.advanceTimersByTimeAsync(0);

      const deletedAssertion = expect(deleted).rejects.toThrow('Disconnected');
      (tf2 as any).haveGCSession = false;
      tf2.emit('disconnectedFromGC');
      const assertion = expect(service.getBackpack()).rejects.toThrow(
        'Not playing TF2',
      );
      bot.isGameWanted.mockReturnValue(false);

      await deletedAssertion;
      await assertion;
      expect(bot.joinGame).not.toHaveBeenCalled();
    });

    it('loads the backpack once for simultaneous requests', async () => {
      const backpacks = Promise.all([
        service.getBackpack(),
        service.getBackpack(),
      ]);
      await jest.advanceTimersByTimeAsync(0);
      expect(bot.joinGame).toHaveBeenCalledTimes(1);

      // The backpack can load before the task continues
      connect();
      loadBackpack();

      await expect(backpacks).resolves.toEqual([[{ id: '1' }], [{ id: '1' }]]);
    });

    it('fails simultaneous requests together and then tries again', async () => {
      const assertions = [1, 2, 3].map(() =>
        expect(service.getBackpack()).rejects.toThrow(
          ServiceUnavailableException,
        ),
      );
      await jest.advanceTimersByTimeAsync(10000);
      await Promise.all(assertions);
      expect(bot.joinGame).toHaveBeenCalledTimes(1);

      const backpack = service.getBackpack();
      await jest.advanceTimersByTimeAsync(0);
      expect(bot.joinGame).toHaveBeenCalledTimes(2);
      connect();
      loadBackpack();
      await expect(backpack).resolves.toEqual([{ id: '1' }]);
    });

    it('does not join while a refresh is leaving the game', async () => {
      connect();
      loadBackpack();
      bot.exitGame.mockImplementation(() => {
        (tf2 as any).haveGCSession = false;
        client.emit('appQuit', 440);
      });
      tf2.emit('itemAcquired', { id: '2' });
      await jest.advanceTimersByTimeAsync(10000);
      expect(bot.exitGame).toHaveBeenCalledWith(440);

      // A backpack that was already on its way does not end the refresh
      tf2.emit('backpackLoaded');
      const deleted = service.deleteItem('1');

      const account = service.getAccount();
      await jest.advanceTimersByTimeAsync(999);
      expect(bot.joinGame).not.toHaveBeenCalled();
      expect((service as any).queue.length()).toBe(1);

      await jest.advanceTimersByTimeAsync(1);
      expect(bot.joinGame).toHaveBeenCalledTimes(1);

      connect();
      loadBackpack();
      await jest.advanceTimersByTimeAsync(0);
      tf2.emit('accountLoaded');
      await expect(account).resolves.toBeDefined();

      expect((tf2 as any).deleteItem).toHaveBeenCalledTimes(1);
      tf2.emit('itemRemoved', { id: '1' });
      await deleted;
    });

    it('joins after Steam disconnects in the middle of a refresh', async () => {
      connect();
      loadBackpack();
      bot.exitGame.mockImplementation(() => {
        (tf2 as any).haveGCSession = false;
        client.emit('appQuit', 440);
      });
      tf2.emit('itemAcquired', { id: '2' });
      await jest.advanceTimersByTimeAsync(10000);
      expect(bot.exitGame).toHaveBeenCalledWith(440);

      service.handleBotDisconnected();
      const connected = service.connectToGC();
      expect(bot.joinGame).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(1000);
      expect(bot.joinGame).toHaveBeenCalledTimes(2);

      connect();
      loadBackpack();
      await connected;
    });
    /* eslint-enable @typescript-eslint/no-explicit-any */
  });

  describe('inventory refresh', () => {
    beforeEach(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (tf2 as any).haveGCSession = true;
    });

    it('waits for a running task before reconnecting to the GC', async () => {
      tf2.emit('itemAcquired', { id: '2' });
      await jest.advanceTimersByTimeAsync(5000);

      const deleted = service.deleteItem('1');
      await jest.advanceTimersByTimeAsync(5000);

      // Refresh is due, but the delete is still waiting on the GC
      expect(bot.exitGame).not.toHaveBeenCalled();

      tf2.emit('itemRemoved', { id: '1' });
      await expect(deleted).resolves.toBeUndefined();
      await jest.advanceTimersByTimeAsync(0);

      expect(bot.exitGame).toHaveBeenCalledWith(440);
      tf2.emit('backpackLoaded');
    });

    it('queues one refresh at a time', async () => {
      const deleted = service.deleteItem('1');
      await jest.advanceTimersByTimeAsync(0);

      tf2.emit('itemAcquired', { id: '2' });
      await jest.advanceTimersByTimeAsync(1000);
      tf2.emit('itemAcquired', { id: '3' });
      await jest.advanceTimersByTimeAsync(10000);

      tf2.emit('itemRemoved', { id: '1' });
      await deleted.catch(() => undefined);
      await jest.advanceTimersByTimeAsync(0);
      tf2.emit('backpackLoaded');
      await jest.advanceTimersByTimeAsync(0);

      expect(bot.exitGame).toHaveBeenCalledTimes(1);
    });
  });

  describe('event waiting', () => {
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const waitForEvent = (...args: unknown[]) =>
      (service as any).waitForEvent(...args) as Promise<unknown[]>;
    const waitForNoEvent = (...args: unknown[]) =>
      (service as any).waitForNoEvent(...args) as Promise<void>;
    /* eslint-enable @typescript-eslint/no-explicit-any */

    const counts = () => [
      tf2.listenerCount('foo'),
      tf2.listenerCount('disconnectedFromGC'),
    ];

    it('waitForEvent resolves on a matching event and cleans up', async () => {
      const base = tf2.listenerCount('disconnectedFromGC');
      const promise = waitForEvent('foo', ([id]: unknown[]) => id === 2);

      tf2.emit('foo', 1);
      expect(counts()).toEqual([1, base + 1]);
      tf2.emit('foo', 2, 'x');

      await expect(promise).resolves.toEqual([2, 'x']);
      expect(counts()).toEqual([0, base]);
    });

    it('waitForEvent times out after 10s and cleans up', async () => {
      const base = tf2.listenerCount('disconnectedFromGC');
      const promise = waitForEvent('foo');
      const assertion = expect(promise).rejects.toThrow(
        'Timed out waiting for event',
      );

      jest.advanceTimersByTime(9999);
      expect(counts()).toEqual([1, base + 1]);
      jest.advanceTimersByTime(1);

      await assertion;
      expect(counts()).toEqual([0, base]);
    });

    it('waitForEvent rejects on disconnect and cleans up', async () => {
      const base = tf2.listenerCount('disconnectedFromGC');
      const promise = waitForEvent('foo');

      tf2.emit('disconnectedFromGC');

      await expect(promise).rejects.toThrow('Disconnected from GC');
      expect(counts()).toEqual([0, base]);
    });

    it('waitForEvent can wait for disconnectedFromGC itself', async () => {
      const base = tf2.listenerCount('disconnectedFromGC');
      const promise = waitForEvent('disconnectedFromGC');

      expect(tf2.listenerCount('disconnectedFromGC')).toBe(base + 1);
      tf2.emit('disconnectedFromGC');

      await expect(promise).resolves.toEqual([]);
      expect(tf2.listenerCount('disconnectedFromGC')).toBe(base);
    });

    it('waitForNoEvent resolves after a quiet period, reset by matches', async () => {
      const base = tf2.listenerCount('disconnectedFromGC');
      const done = jest.fn();
      const promise = waitForNoEvent('foo', 1000).then(done);

      jest.advanceTimersByTime(900);
      tf2.emit('foo');
      jest.advanceTimersByTime(900);
      await Promise.resolve();
      expect(done).not.toHaveBeenCalled();
      expect(counts()).toEqual([1, base + 1]);

      jest.advanceTimersByTime(100);
      await promise;
      expect(done).toHaveBeenCalled();
      expect(counts()).toEqual([0, base]);
    });

    it('waitForNoEvent ignores non-matching events', async () => {
      const promise = waitForNoEvent(
        'foo',
        1000,
        ([id]: unknown[]) => id === 1,
      );

      jest.advanceTimersByTime(900);
      tf2.emit('foo', 2);
      jest.advanceTimersByTime(100);

      await expect(promise).resolves.toBeUndefined();
    });

    it('waitForNoEvent rejects on disconnect and cleans up', async () => {
      const base = tf2.listenerCount('disconnectedFromGC');
      const promise = waitForNoEvent('foo', 1000);

      tf2.emit('disconnectedFromGC');

      await expect(promise).rejects.toThrow('Disconnected from GC');
      expect(counts()).toEqual([0, base]);
      jest.advanceTimersByTime(5000);
    });
  });
});
