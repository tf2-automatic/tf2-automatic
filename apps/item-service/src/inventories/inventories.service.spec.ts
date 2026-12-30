import { RedisService } from '@liaoliaots/nestjs-redis';
import { pack } from 'msgpackr';
import SteamID from 'steamid';
import { InventoriesService } from './inventories.service';

jest.mock('@tf2-automatic/config', () => ({
  ...jest.requireActual('@tf2-automatic/config'),
  getUserAgentOrThrow: () => 'test',
}));

jest.mock('bullmq', () => ({
  ...jest.requireActual('bullmq'),
  QueueEvents: jest.fn(),
}));

describe('InventoriesService', () => {
  it.each([
    ['a cached error', [Buffer.from('1'), pack({ statusCode: 403 }), null]],
    ['an expired inventory', [null, null, null]],
  ])('treats %s as a missing inventory', async (_, fields) => {
    const redis = {
      hmgetBuffer: async () => fields,
    };
    const service = new InventoriesService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { getOrThrow: () => redis } as unknown as RedisService,
      {} as never,
      { opts: {} } as never,
      {} as never,
    );

    await expect(
      service.getItemByAsset(new SteamID('76561198120070906'), '1'),
    ).rejects.toThrow('Inventory not found');
  });
});
