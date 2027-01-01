import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { HeartbeatsModule } from '../heartbeats/heartbeats.module';
import { TradesService } from './trades.service';
import { TradesController } from './trades.controller';
import { TradesProcessor } from './trades.processor';
import { ExchangeDetailsProcessor } from './exchange-details.processor';
import { INVENTORY_EXPIRE_TIME } from '../inventories/inventory-cache.service';
import { defaultJobOptions } from '@tf2-automatic/queue';
import { ClsModule } from 'nestjs-cls';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'trades',
      defaultJobOptions,
    }),
    BullModule.registerQueue({
      name: 'exchange-details',
      defaultJobOptions: {
        ...defaultJobOptions,
        // Both bots in a trade report it, but one job is enough
        removeOnComplete: { age: INVENTORY_EXPIRE_TIME },
      },
    }),
    HeartbeatsModule,
    ClsModule.forFeature(),
  ],
  providers: [TradesService, TradesProcessor, ExchangeDetailsProcessor],
  controllers: [TradesController],
})
export class TradesModule {}
