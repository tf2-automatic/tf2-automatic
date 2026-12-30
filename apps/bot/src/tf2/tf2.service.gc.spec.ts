import { EventEmitter } from 'events';
import Language from 'tf2/language';
import { TF2Service } from './tf2.service';

// Uses the real tf2 library with a fake Steam client
describe('TF2Service GC session', () => {
  let client: EventEmitter & {
    _playingAppIds: number[];
    sendToGC: jest.Mock;
  };
  let service: TF2Service;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let tf2: any;

  const setGames = (appids: number[]) => {
    const quit = client._playingAppIds.filter((id) => !appids.includes(id));
    const launched = appids.filter((id) => !client._playingAppIds.includes(id));
    client._playingAppIds = appids;
    quit.forEach((id) => client.emit('appQuit', id));
    launched.forEach((id) => client.emit('appLaunched', id));
  };

  const receive = (type: number) =>
    client.emit('receivedFromGC', 440, type, Buffer.alloc(0));

  const loadBackpack = () => {
    tf2.backpack = [{ id: '1' }];
    tf2.emit('backpackLoaded');
  };

  const hellos = () =>
    client.sendToGC.mock.calls.filter(
      ([, type]) => type === Language.ClientHello,
    ).length;

  beforeEach(() => {
    jest.useFakeTimers();

    client = Object.assign(new EventEmitter(), {
      packageName: 'steam-user',
      packageVersion: '5.3.0',
      steamID: {},
      _playingAppIds: [] as number[],
      sendToGC: jest.fn(),
    });
    service = new TF2Service(
      {
        getClient: () => client,
        joinGame: () => {
          setGames([440]);
          return true;
        },
        exitGame: () => setGames([]),
      } as never,
      { publish: jest.fn().mockResolvedValue(undefined) } as never,
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tf2 = (service as any).tf2;

    setGames([]);
    setGames([440]);
    receive(Language.ClientWelcome);
    loadBackpack();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('returns the backpack while there is a session', () => {
    expect(service.getBackpack()).toEqual([{ id: '1' }]);
  });

  it('drops the backpack and reconnects when the GC says goodbye', async () => {
    // The hello interval from the first connect stops after 5 seconds
    await jest.advanceTimersByTimeAsync(5000);
    const before = hellos();

    receive(Language.ClientGoodbye);

    expect(() => service.getBackpack()).toThrow('Backpack not loaded');
    expect(hellos()).toBe(before + 1);

    receive(Language.ClientWelcome);
    loadBackpack();
    expect(service.getBackpack()).toEqual([{ id: '1' }]);
  });

  it('drops the backpack without reconnecting when Steam disconnects', () => {
    const before = hellos();
    client._playingAppIds = [];
    client.emit('disconnected');

    expect(() => service.getBackpack()).toThrow('Backpack not loaded');
    expect(hellos()).toBe(before);
  });

  it('drops the backpack when the game is closed', () => {
    setGames([]);

    expect(() => service.getBackpack()).toThrow('Backpack not loaded');
  });

  it('keeps the backpack during its own refresh until that fails', async () => {
    tf2.emit('itemAcquired', { id: '2' });
    await jest.advanceTimersByTimeAsync(10000);

    expect(client._playingAppIds).toEqual([]);
    expect(service.getBackpack()).toEqual([{ id: '1' }]);

    // No backpack is loaded within 10 seconds
    await jest.advanceTimersByTimeAsync(10000);
    expect(() => service.getBackpack()).toThrow('Backpack not loaded');
  });
});
