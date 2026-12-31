import { HttpException, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'net';
import { InventoriesController } from './inventories.controller';
import { InventoriesService } from './inventories.service';

describe('InventoriesController', () => {
  const service = { getInventory: jest.fn(), getRetryAfter: jest.fn() };
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [InventoriesController],
      providers: [{ provide: InventoriesService, useValue: service }],
    }).compile();

    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1');
  });

  afterAll(() => app.close());

  const get = () => {
    const { port } = app.getHttpServer().address() as AddressInfo;
    return fetch(
      `http://127.0.0.1:${port}/inventories/76561198120070906/440/2`,
    );
  };

  it('should be defined', () => {
    expect(app.get(InventoriesController)).toBeDefined();
  });

  it.each([
    [429, 30, '30'],
    [429, 0, null],
    [401, 30, null],
  ])(
    'answers %i with %i seconds left and Retry-After %s',
    async (status, left, header) => {
      service.getInventory.mockRejectedValue(new HttpException('no', status));
      service.getRetryAfter.mockReturnValue(left);

      const response = await get();
      expect(response.status).toBe(status);
      expect(response.headers.get('retry-after')).toBe(header);
    },
  );

  it('responds with the inventory', async () => {
    service.getInventory.mockResolvedValue([]);

    const response = await get();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual([]);
  });
});
