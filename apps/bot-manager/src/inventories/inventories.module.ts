import { Module } from '@nestjs/common';
import { HeartbeatsModule } from '../heartbeats/heartbeats.module';
import { InventoriesController } from './inventories.controller';
import { InventoriesService } from './inventories.service';
import { InventoryCacheService } from './inventory-cache.service';
import { BullModule } from '@nestjs/bullmq';
import { InventoriesProcessor } from './inventories.processor';
import { defaultJobOptions } from '@tf2-automatic/queue';
import { RelayModule } from '@tf2-automatic/nestjs-relay';
import { ClsModule } from 'nestjs-cls';

@Module({
  imports: [
    HeartbeatsModule,
    BullModule.registerQueue({
      name: 'inventories',
      defaultJobOptions,
    }),
    RelayModule,
    ClsModule.forFeature(),
  ],
  controllers: [InventoriesController],
  providers: [InventoriesService, InventoryCacheService, InventoriesProcessor],
})
export class InventoriesModule {}
