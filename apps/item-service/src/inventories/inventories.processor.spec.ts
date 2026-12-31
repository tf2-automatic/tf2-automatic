import { NestEventsService } from '@tf2-automatic/nestjs-events';
import { ClsService } from 'nestjs-cls';
import { InventoriesProcessor } from './inventories.processor';
import { InventoriesService } from './inventories.service';

jest.mock('@tf2-automatic/config', () => ({
  ...jest.requireActual('@tf2-automatic/config'),
  getUserAgentOrThrow: () => 'test',
}));

describe('InventoriesProcessor', () => {
  it.each([
    [true, 0, true],
    [false, 0, false],
    [false, 1, true],
  ])(
    'with useCache %s and %i attempts uses the cache: %s',
    async (useCache, attemptsMade, expected) => {
      const fetchInventoryBySteamID = jest.fn().mockResolvedValue([]);
      const processor = new InventoriesProcessor(
        {
          fetchInventoryBySteamID,
          saveInventory: jest.fn(),
        } as unknown as InventoriesService,
        {} as NestEventsService,
        { get: () => 1 } as unknown as ClsService,
      );

      await processor.processJob({
        attemptsMade,
        data: { options: { steamid64: '76561198120070906', useCache } },
      } as never);

      expect(fetchInventoryBySteamID).toHaveBeenCalledWith(
        expect.anything(),
        expected,
      );
    },
  );
});
