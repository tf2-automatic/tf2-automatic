import { RedisService } from '@liaoliaots/nestjs-redis';
import { HttpException } from '@nestjs/common';
import { NestEventsService } from '@tf2-automatic/nestjs-events';
import { RelayService } from '@tf2-automatic/nestjs-relay';
import { Binary, NameGenerator, SKU } from '@tf2-automatic/tf2-format';
import { pack, unpack } from 'msgpackr';
import { SavePriceDto } from '@tf2-automatic/dto';
import { InventoriesService } from '../inventories/inventories.service';
import { SchemaService } from '../schema/schema.service';
import { PricesService } from './prices.service';

jest.mock('@tf2-automatic/config', () => ({
  ...jest.requireActual('@tf2-automatic/config'),
  getUserAgentOrThrow: () => 'test',
}));

const mockLocked: string[][] = [];

jest.mock('@tf2-automatic/locking', () => ({
  LockDuration: { SHORT: 0, MEDIUM: 1 },
  Locker: class {
    using(resources: string[], _: number, routine: (s: object) => unknown) {
      mockLocked.push(resources);
      return routine({ aborted: false });
    }
  },
}));

describe('PricesService', () => {
  const owner = '76561198120070906';
  const other = '76561198000000000';

  const key = { defindex: 5021, quality: 6 };
  const assetPrice = (item: object | null = null, steamid = owner) => ({
    id: 'id',
    item,
    name: null,
    asset: { id: '1', owner: steamid },
    createdAt: 1,
    updatedAt: 1,
  });

  const names = new NameGenerator({
    getSchemaItemByDefindex: () => ({
      item_name: 'Thing',
      proper_name: false,
      item_quality: 6,
    }),
    fetchSchemaItemByDefindex: jest.fn(),
    getQualityById: (id: number) => (id === 11 ? 'Strange' : undefined),
    fetchQualityById: async (id: number) => id.toString(),
    getEffectById: () => 'Hot',
    fetchEffectById: jest.fn(),
    getPaintkitById: () => 'Paint',
    fetchPaintkitById: jest.fn(),
  } as never);

  let stored: object | null;
  let multi: Record<'hset' | 'hdel' | 'sadd' | 'srem' | 'exec', jest.Mock>;
  let inventories: Record<string, jest.Mock>;
  let service: PricesService;
  let loaded: () => Promise<void>;

  beforeEach(async () => {
    mockLocked.length = 0;
    stored = null;

    multi = {} as typeof multi;
    for (const method of ['hset', 'hdel', 'sadd', 'srem', 'exec'] as const) {
      multi[method] = jest.fn(() => multi);
    }

    inventories = {
      getItemByAsset: jest.fn().mockResolvedValue(key),
      getInventoryItemsFromCache: jest.fn().mockResolvedValue({ items: {} }),
      addJob: jest.fn().mockResolvedValue(undefined),
    };

    const subscribe = jest.fn();

    service = new PricesService(
      {
        getOrThrow: () => ({
          multi: () => multi,
          smembers: async () => ['id'],
          hgetBuffer: async () => stored && pack(stored),
          hmgetBuffer: async () => [stored && pack(stored)],
        }),
      } as unknown as RedisService,
      { subscribe } as unknown as NestEventsService,
      { getNameGenerator: () => names } as unknown as SchemaService,
      { publishEvent: jest.fn() } as unknown as RelayService,
      inventories as unknown as InventoriesService,
    );

    await service.onApplicationBootstrap();
    loaded = () => subscribe.mock.calls[0][3]({ data: { steamid64: owner } });
  });

  const saved = () => unpack(multi.hset.mock.calls[0][2]);
  const save = (dto: object) => service.savePrice(dto as SavePriceDto);

  it('uses the same lock key for all writers', async () => {
    stored = assetPrice(key);

    await save({ item: key });
    await service.deletePrice('id');
    await loaded();

    expect(mockLocked).toEqual([
      [expect.stringMatching(/^prices:/)],
      ['prices:id'],
      ['prices:id'],
    ]);
  });

  it('saves the owner of the asset as a SteamID64', async () => {
    await save({
      asset: { id: '1', owner: 'STEAM_0:0:79902589' },
    });

    expect(saved().asset.owner).toBe(owner);
    expect(multi.sadd).toHaveBeenCalledWith(
      'price-index-asset:' + owner,
      expect.any(String),
    );
  });

  it('removes the asset from the index of the old owner', async () => {
    stored = assetPrice(key, other);

    await save({ asset: { id: '1', owner } });

    expect(multi.srem).toHaveBeenCalledWith('price-index-asset:' + other, 'id');
  });

  it('does not save the item of an unknown asset', async () => {
    inventories.getItemByAsset.mockResolvedValue(
      Binary.decode(Binary.encode({ defindex: -1, quality: -1 })),
    );

    await expect(save({ asset: { id: '1', owner } })).resolves.toMatchObject({
      item: null,
    });
    expect(inventories.addJob).not.toHaveBeenCalled();
  });

  it('ignores prices of another owner when an inventory is loaded', async () => {
    stored = assetPrice(null, other);

    await loaded();

    expect(multi.exec).not.toHaveBeenCalled();
  });

  it('names a strange unusual skin', async () => {
    const skin = {
      defindex: 15000,
      quality: -1,
      effect: 701,
      paintkit: 5,
      wear: 1,
      elevated: true,
    };
    stored = assetPrice();
    inventories.getInventoryItemsFromCache.mockResolvedValue({
      items: { '1': skin },
    });

    await loaded();

    expect(saved().item).toEqual(skin);
    expect(multi.sadd).toHaveBeenCalledWith(
      'price-index-sku:' + SKU.fromObject(skin),
      'id',
    );
  });

  it('skips an unknown item when an inventory is loaded', async () => {
    stored = assetPrice();
    inventories.getInventoryItemsFromCache.mockResolvedValue({
      items: { '1': { defindex: -1, quality: -1 } },
    });

    await loaded();

    expect(multi.exec).not.toHaveBeenCalled();
  });

  it('changes nothing if the cached inventory is an error', async () => {
    stored = assetPrice();
    inventories.getInventoryItemsFromCache.mockRejectedValue(
      new HttpException('Private inventory', 403),
    );

    await expect(loaded()).resolves.toBeUndefined();
    expect(multi.exec).not.toHaveBeenCalled();
  });

  it('removes a deleted price from the name and item indexes', async () => {
    stored = { ...assetPrice(key), name: 'Key' };

    await service.deletePrice('id');

    expect(multi.srem).toHaveBeenCalledWith('price-index-name:Key', 'id');
    expect(multi.srem).toHaveBeenCalledWith(
      'price-index-item:' + Buffer.from(Binary.encode(key)).toString('base64'),
      'id',
    );
  });
});
