import { Test, TestingModule } from '@nestjs/testing';
import request from 'request';
import SteamID from 'steamid';
import { BotService } from './bot.service';

// Keeps the real request.defaults, so the stub gets the merged headers
jest.mock('request', () =>
  Object.assign(
    jest.fn((_options, callback) => callback(null, { statusCode: 200 }, '')),
    jest.requireActual('request'),
  ),
);

describe('BotService', () => {
  let service: BotService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: BotService,
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<BotService>(BotService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

describe('BotService accept header', () => {
  const requestMock = request as unknown as jest.Mock;
  const startTimer = jest.fn(() => jest.fn());

  let service: BotService;

  beforeEach(() => {
    jest.clearAllMocks();

    service = new BotService(
      {} as never,
      { getOrThrow: () => ({ username: 'bot', pollInterval: -1 }) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { startTimer } as never,
    );
  });

  const getAccept = () => {
    expect(requestMock).toHaveBeenCalledTimes(1);
    return requestMock.mock.calls[0][0].headers.Accept;
  };

  it('asks for HTML when it loads a trade offer page', async () => {
    const offer = service.getManager().createOffer('76561198120070906');
    await new Promise<void>((resolve) => offer.getUserDetails(() => resolve()));

    expect(getAccept()).toBe('text/html');
  });

  it('asks for HTML when it resets item notifications', async () => {
    await new Promise<void>((resolve) =>
      service.getCommunity().resetItemNotifications(() => resolve()),
    );

    expect(getAccept()).toBe('text/html');
  });

  it('does not ask for HTML when it loads JSON', async () => {
    await new Promise<void>((resolve) =>
      service
        .getCommunity()
        .getUserInventoryContents(
          '76561198120070906',
          440,
          '2',
          false,
          'english',
          () => resolve(),
        ),
    );

    expect(getAccept()).toBeUndefined();
  });
});

describe('BotService web session', () => {
  const getWebCookies = jest.fn();

  let service: BotService;
  let client: ReturnType<BotService['getClient']>;

  beforeEach(() => {
    jest.useFakeTimers();
    getWebCookies.mockReset().mockRejectedValue(new Error('Steam is down'));

    service = new BotService(
      {} as never,
      { getOrThrow: () => ({ username: 'bot', pollInterval: -1 }) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    client = service.getClient();
    Object.assign(client, {
      steamID: new SteamID('76561198120070906'),
      _logOnDetails: { access_token: 'token' },
      _getLoginSession: () => ({ getWebCookies }),
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('does not throw when the bot is disconnected', () => {
    client.steamID = null;

    expect(() => service.webLogOn()).not.toThrow();
    expect(getWebCookies).not.toHaveBeenCalled();
  });

  it('tries again when the bot is connected', async () => {
    service.webLogOn();
    await jest.advanceTimersByTimeAsync(1000);

    expect(getWebCookies).toHaveBeenCalledTimes(2);
  });

  it('does not try again when the bot is disconnected', async () => {
    service.webLogOn();
    client.steamID = null;
    await jest.advanceTimersByTimeAsync(1000);

    expect(getWebCookies).toHaveBeenCalledTimes(1);
  });
});
