import { Injectable } from '@nestjs/common';
import {
  HealthIndicatorResult,
  HealthIndicatorService,
} from '@nestjs/terminus';
import { BotService } from '../bot/bot.service';

@Injectable()
export class BotHealthIndicator {
  constructor(
    private readonly botService: BotService,
    private readonly healthIndicatorService: HealthIndicatorService,
  ) {}

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    const indicator = this.healthIndicatorService.check(key);

    const readyOrReason = await this.botService.isReady();
    if (readyOrReason === true) {
      return indicator.up();
    }

    return indicator.down({ message: readyOrReason });
  }
}
