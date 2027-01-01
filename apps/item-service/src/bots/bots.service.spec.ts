import { HttpService } from '@nestjs/axios';
import { of } from 'rxjs';
import { ManagerService } from '../manager/manager.service';
import { BotsService } from './bots.service';

describe('BotsService', () => {
  const bots = [
    { steamid64: '1', host: 'a', port: 1 },
    { steamid64: '2', host: 'b', port: 2 },
  ];

  const createService = (keys: Record<string, string>) => {
    const httpService = {
      get: jest.fn((url: string) => {
        const bot = bots.find((b) => url.includes(`//${b.host}:`));
        return of({
          data: {
            steamid64: bot?.steamid64,
            apiKey: keys[bot?.host ?? ''] ?? null,
          },
        });
      }),
    };

    return new BotsService(
      httpService as unknown as HttpService,
      {
        getRunningBots: jest.fn().mockResolvedValue(bots),
      } as unknown as ManagerService,
    );
  };

  beforeEach(() => {
    // Pick the second bot
    jest.spyOn(Math, 'random').mockReturnValue(0.9);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reads the api key from the bot that was picked', async () => {
    const service = createService({ a: 'key1', b: 'key2' });

    await expect(service.getApiKey()).resolves.toBe('key2');
  });

  it('uses another bot if the picked bot has no api key', async () => {
    const service = createService({ a: 'key1' });

    await expect(service.getApiKey()).resolves.toBe('key1');
  });

  it('fails if no bot has an api key', async () => {
    const service = createService({});

    await expect(service.getApiKey()).rejects.toThrow(
      'No running bot has an API key',
    );
  });
});
