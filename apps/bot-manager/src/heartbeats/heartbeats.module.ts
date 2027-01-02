import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { BotStatus, OfflineBotJobsService } from '@tf2-automatic/queue';
import { HeartbeatsController } from './heartbeats.controller';
import { BotSelectorService } from './bot-selector.service';
import { HeartbeatsService } from './heartbeats.service';
import { BullModule } from '@nestjs/bullmq';
import { HeartbeatsProcessor } from './heartbeats.processor';

@Module({
  imports: [
    DiscoveryModule,
    BullModule.registerQueue({
      name: 'heartbeats',
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: true,
        removeOnFail: true,
      },
    }),
  ],
  controllers: [HeartbeatsController],
  providers: [
    HeartbeatsService,
    BotSelectorService,
    HeartbeatsProcessor,
    OfflineBotJobsService,
    { provide: BotStatus, useExisting: HeartbeatsService },
  ],
  exports: [HeartbeatsService, BotSelectorService, BotStatus],
})
export class HeartbeatsModule {}
