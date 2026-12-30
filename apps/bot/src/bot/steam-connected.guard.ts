import {
  CanActivate,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BotService } from './bot.service';

@Injectable()
export class SteamConnectedGuard implements CanActivate {
  constructor(private readonly botService: BotService) {}

  async canActivate(): Promise<boolean> {
    const ready = await this.botService.isReady();
    if (ready !== true) {
      throw new ServiceUnavailableException(ready);
    }

    return true;
  }
}
