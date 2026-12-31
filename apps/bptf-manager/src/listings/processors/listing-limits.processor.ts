import { Processor } from '@nestjs/bullmq';
import { ClsService } from 'nestjs-cls';
import { AccountWorkerHost } from '../../common/account-worker-host';
import { bullWorkerSettings } from '@tf2-automatic/queue';
import { ListingLimitsService } from '../listing-limits.service';
import { TokensService } from '../../tokens/tokens.service';
import { Job } from 'bullmq';
import axios, { isAxiosError } from 'axios';
import { Token } from '@tf2-automatic/bptf-manager-data';
import { ListingLimitsResponse } from '../interfaces/bptf.interface';
import SteamID from 'steamid';

@Processor('listing-limits', {
  settings: bullWorkerSettings,
})
export class ListingLimitsProcessor extends AccountWorkerHost {
  constructor(
    private readonly listingLimitsService: ListingLimitsService,
    private readonly tokensService: TokensService,
    cls: ClsService,
  ) {
    super(cls);
  }

  async processJob(job: Job): Promise<void> {
    const steamid = new SteamID(job.data.steamid64);

    const token = await this.tokensService.getToken(steamid);

    const start = Date.now();
    const result = await this.getLimits(token);
    const duration = Date.now() - start;

    const limits = {
      cap: result.listings.total,
      used: result.listings.used,
      promoted: result.listings.promotionSlotsAvailable,
    };

    this.logger.debug(
      `Got listing limits (cap: ${limits.cap}, used: ${limits.used}, promoted: ${limits.promoted}) in ${duration}ms`,
    );

    await this.listingLimitsService.saveLimits(steamid, limits);
  }

  private getLimits(token: Token): Promise<ListingLimitsResponse> {
    return axios
      .get<ListingLimitsResponse>(
        'https://api.backpack.tf/api/classifieds/limits',
        {
          headers: {
            'X-Auth-Token': token.value,
          },
        },
      )
      .then((response) => response.data);
  }
}
