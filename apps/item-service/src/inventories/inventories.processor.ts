import { Processor } from '@nestjs/bullmq';
import { InventoriesService } from './inventories.service';
import {
  CustomJob,
  CustomWorkerHost,
  bullWorkerSettings,
  JobData,
  CustomUnrecoverableError,
  errorToEvent,
} from '@tf2-automatic/queue';
import { ClsService } from 'nestjs-cls';
import SteamID from 'steamid';
import {
  INVENTORY_ERROR_EVENT,
  INVENTORY_FAILED_EVENT,
  InventoryErrorEvent,
  InventoryFailedEvent,
  InventoryJobOptions,
} from '@tf2-automatic/item-service-data';
import { NestEventsService } from '@tf2-automatic/nestjs-events';

type InventoryJobData = JobData<InventoryJobOptions>;

@Processor('inventories', {
  settings: bullWorkerSettings,
  // A job waits up to 10 seconds for the bot-manager, and must not block the other jobs
  concurrency: 10,
  limiter: {
    max: 1,
    duration: 1000,
  },
})
export class InventoriesProcessor extends CustomWorkerHost<InventoryJobData> {
  // Longer than the inventory jobs in the bot-manager, because this job waits for them
  protected override readonly defaultMaxTime = 15 * 60 * 1000;

  constructor(
    private readonly inventoriesService: InventoriesService,
    private readonly eventsService: NestEventsService,
    private readonly cls: ClsService,
  ) {
    super(cls);
  }

  async onJobFailed(
    job: CustomJob<InventoryJobData>,
    err: unknown,
  ): Promise<void> {
    const { unrecoverable, error, response } = errorToEvent(err);

    const data: (InventoryErrorEvent | InventoryFailedEvent)['data'] = {
      job: job.data.options,
      error,
      response,
    };

    await this.eventsService.publish(
      unrecoverable ? INVENTORY_ERROR_EVENT : INVENTORY_FAILED_EVENT,
      data,
      new SteamID(job.data.options.steamid64),
    );

    if (err instanceof CustomUnrecoverableError) {
      await this.inventoriesService.saveInventory(
        new SteamID(job.data.options.steamid64),
        {
          timestamp: this.cls.get('timestamp'),
          error: err.response,
          result: null,
          ttl: job.data.options.ttl,
        },
      );
    }
  }

  async processJob(job: CustomJob<InventoryJobData>): Promise<void> {
    const steamid = new SteamID(job.data.options.steamid64);

    const inventory = await this.inventoriesService.fetchInventoryBySteamID(
      steamid,
      // A retry can use what the bot-manager loaded for an earlier attempt, but nothing from before the job
      job.data.options.useCache || job.attemptsMade > 0,
      job.data.options.useCache ? 0 : Math.floor(job.timestamp / 1000),
    );

    await this.inventoriesService.saveInventory(steamid, {
      result: inventory,
      error: null,
      timestamp: this.cls.get('timestamp'),
      ttl: job.data.options.ttl,
    });
  }
}
