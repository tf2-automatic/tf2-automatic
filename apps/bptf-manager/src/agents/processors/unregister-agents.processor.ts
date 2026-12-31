import { Processor } from '@nestjs/bullmq';
import { ClsService } from 'nestjs-cls';
import { AccountWorkerHost } from '../../common/account-worker-host';
import { bullWorkerSettings } from '@tf2-automatic/queue';
import { Job } from 'bullmq';
import SteamID from 'steamid';
import { AgentsService } from '../agents.service';
import { AgentJobData } from '../interfaces/queue.interface';
import { failWithoutToken } from './register-agents.processor';

@Processor('unregisterAgents', {
  settings: bullWorkerSettings,
})
export class UnregisterAgentsProcessor extends AccountWorkerHost {
  constructor(
    private readonly agentsService: AgentsService,
    cls: ClsService,
  ) {
    super(cls);
  }

  async processJob(job: Job<AgentJobData>): Promise<void> {
    const steamid = new SteamID(job.data.steamid64);

    await this.agentsService
      .cleanupAndUnregisterAgent(steamid)
      .catch(failWithoutToken);
  }
}
