import { AsyncLocalStorage } from 'async_hooks';
import { EXCHANGE_DETAILS_EVENT } from '@tf2-automatic/bot-manager-data';
import { DelayedError } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { ExchangeDetailsProcessor } from './exchange-details.processor';

describe('ExchangeDetailsProcessor', () => {
  const bot = { steamid64: '76561198120070906' };
  const partner = { steamid64: '76561198253325712', running: true };
  const offer = {
    id: '1',
    tradeID: '2',
    state: 3,
    partner: partner.steamid64,
  };
  const moveToDelayed = jest.fn();
  const job = {
    timestamp: Date.now(),
    data: { bot: bot.steamid64, options: { offer }, metadata: {} },
    moveToDelayed,
  } as never;

  const create = (getBot: jest.Mock, cachedPartner: unknown = null) => {
    const getExchangeDetails = jest
      .fn()
      .mockResolvedValue({ sentItems: ['a'], receivedItems: ['b'] });
    const publish = jest.fn().mockResolvedValue(undefined);
    const processor = new ExchangeDetailsProcessor(
      { getExchangeDetails } as never,
      { getBot, getCachedBot: async () => cachedPartner } as never,
      { publish } as never,
      new ClsService(new AsyncLocalStorage()),
    );
    Object.assign(processor, {
      botStatus: { isBotOffline: async () => true },
    });
    Object.defineProperty(processor, 'worker', {
      value: {
        toKey: (key: string) => key,
        client: Promise.resolve({ runCommand: jest.fn() }),
      },
    });
    return { processor, getExchangeDetails, publish };
  };

  it('publishes the exchange details event', async () => {
    const { processor, getExchangeDetails, publish } = create(
      jest.fn().mockResolvedValue(bot),
    );

    await processor.processJob(job);

    expect(getExchangeDetails).toHaveBeenCalledWith(bot, '1', true);
    expect(publish).toHaveBeenCalledWith(
      EXCHANGE_DETAILS_EVENT,
      { offer, details: { sentItems: ['a'], receivedItems: ['b'] } },
      expect.anything(),
    );
  });

  it('uses the partner if it is our bot and the other bot is offline', async () => {
    const getBot = jest
      .fn()
      .mockRejectedValueOnce(new Error('Bot is not running'))
      .mockResolvedValueOnce(partner);
    const { processor, getExchangeDetails, publish } = create(getBot, partner);

    await processor.process(job, 'token');

    expect(getExchangeDetails).toHaveBeenCalledWith(partner, '1', true);

    // The items are swapped, because the event is from the side of the offline bot
    const [, data, steamid] = publish.mock.calls[0];
    expect(data).toEqual({
      offer,
      details: { sentItems: ['b'], receivedItems: ['a'] },
    });
    expect(steamid.getSteamID64()).toBe(bot.steamid64);
  });

  it('waits for the bot if the partner is not our bot', async () => {
    const { processor, getExchangeDetails } = create(jest.fn());

    await expect(processor.process(job, 'token')).rejects.toBeInstanceOf(
      DelayedError,
    );

    expect(moveToDelayed).toHaveBeenCalled();
    expect(getExchangeDetails).not.toHaveBeenCalled();
  });

  it('fails with the error of the first bot if the partner is not our bot', async () => {
    const error = new Error('Bot is not running');
    const { processor } = create(
      jest
        .fn()
        .mockRejectedValueOnce(error)
        .mockRejectedValueOnce(new Error('Bot not found')),
    );

    await expect(processor.processJob(job)).rejects.toBe(error);
  });
});
