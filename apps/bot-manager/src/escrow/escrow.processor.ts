import { Processor } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import {
  bullWorkerSettings,
  CustomJob,
  CustomUnrecoverableError,
  CustomWorkerHost,
  DelaysOfflineBotJobs,
} from '@tf2-automatic/queue';
import { ClsService } from 'nestjs-cls';
import { EscrowJobData } from './escrow.types';
import { EscrowService } from './escrow.service';
import SteamID from 'steamid';
import { BotSelectorService } from '../heartbeats/bot-selector.service';

@DelaysOfflineBotJobs()
@Processor('escrow', {
  settings: bullWorkerSettings,
  limiter: {
    max: 1,
    duration: 1000,
  },
})
export class EscrowProcessor extends CustomWorkerHost<EscrowJobData> {
  constructor(
    private readonly escrowService: EscrowService,
    private readonly botSelector: BotSelectorService,
    private readonly cls: ClsService,
  ) {
    super(cls);
  }

  async preErrorHandler(
    job: CustomJob<EscrowJobData>,
    err: unknown,
  ): Promise<void> {
    return this.botSelector.handleError(job, err);
  }

  async onJobFailed(
    job: CustomJob<EscrowJobData, unknown, string>,
    err: unknown,
  ): Promise<void> {
    if (!(err instanceof CustomUnrecoverableError)) {
      return;
    }

    await this.escrowService.saveEscrow(
      new SteamID(job.data.options.steamid64),
      {
        timestamp: this.cls.get('timestamp'),
        error: err.response,
        result: null,
        bot: this.cls.get('bot'),
        ttl: job.data.options.ttl,
      },
    );
  }

  async processJob(job: Job<EscrowJobData>): Promise<void> {
    const bot = await this.botSelector.selectBot(job);

    this.logger.debug(`Bot ${bot.steamid64} selected`);

    this.cls.set('bot', bot.steamid64);

    const result = await this.escrowService.getEscrowFromBot(
      bot,
      new SteamID(job.data.options.steamid64),
      job.data.options.token,
      job.data.options.offerId,
    );

    await this.botSelector.handleSuccess(job, bot);

    await this.escrowService.saveEscrow(
      new SteamID(job.data.options.steamid64),
      {
        timestamp: this.cls.get('timestamp'),
        error: null,
        result,
        bot: this.cls.get('bot'),
        ttl: job.data.options.ttl,
      },
    );
  }
}
