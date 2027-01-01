import { BotService } from './bot.service';

describe('BotService', () => {
  const createService = (apiKey: string | null): BotService =>
    Object.assign(Object.create(BotService.prototype), {
      username: 'account',
      manager: { apiKey },
      client: {
        steamID: { getSteamID64: () => '76561198120070906' },
        accountInfo: { name: 'name' },
      },
    });

  it('returns the api key', () => {
    expect(createService('key').getBot().apiKey).toBe('key');
  });

  it('returns the bot without an api key if it is not set', () => {
    const bot = createService(null).getBot();

    expect(bot.steamid64).toBe('76561198120070906');
    expect(bot.apiKey).toBeUndefined();
  });
});
