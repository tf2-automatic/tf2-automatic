import 'reflect-metadata';
import { PRIORITY_LIMIT } from 'bullmq';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EnqueueInventoryDto } from './inventories';
import { TradeQueueJobDto } from './trades';

describe.each([EnqueueInventoryDto, TradeQueueJobDto])('%p', (Dto) => {
  async function priorityErrors(priority?: number) {
    const errors = await validate(
      plainToInstance<object, object>(Dto, { priority }),
    );
    return errors.filter((e) => e.property === 'priority');
  }

  it.each([undefined, 1, PRIORITY_LIMIT])(
    'accepts priority %p',
    async (priority) => {
      expect(await priorityErrors(priority)).toHaveLength(0);
    },
  );

  it.each([0, PRIORITY_LIMIT + 1])('rejects priority %p', async (priority) => {
    expect(await priorityErrors(priority)).toHaveLength(1);
  });
});
