import { Bot as ManagerBot } from '@tf2-automatic/bot-manager-data';
import {
  Bot,
  BOT_FULL_PATH,
  TF2_BACKPACK_FULL_PATH,
  TF2Item,
} from '@tf2-automatic/bot-data';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { Injectable, NotFoundException } from '@nestjs/common';
import { ManagerService } from '../manager/manager.service';

@Injectable()
export class BotsService {
  constructor(
    private readonly httpService: HttpService,
    private readonly managerService: ManagerService,
  ) {}

  async getApiKey(): Promise<string> {
    const bots = await this.managerService.getRunningBots();

    if (bots.length === 0) {
      throw new NotFoundException('No bots found');
    }

    // Start at a random bot, and skip bots without an API key
    const start = Math.floor(Math.random() * bots.length);

    for (let i = 0; i < bots.length; i++) {
      const bot = bots[(start + i) % bots.length];

      const info = await this.getBot(bot);

      if (bot.steamid64 !== info.steamid64) {
        throw new NotFoundException('Bot not found');
      }

      if (info.apiKey) {
        return info.apiKey;
      }
    }

    throw new NotFoundException('No running bot has an API key');
  }

  async getBot(bot: ManagerBot): Promise<Bot> {
    const url = this.getBotUrl(bot, BOT_FULL_PATH);

    const response = await firstValueFrom(this.httpService.get<Bot>(url));

    return response.data;
  }

  async getTF2Inventory(bot: ManagerBot): Promise<TF2Item[]> {
    const url = this.getBotUrl(bot, TF2_BACKPACK_FULL_PATH);

    const response = await firstValueFrom(this.httpService.get<TF2Item[]>(url));

    return response.data;
  }

  private getBotUrl(bot: ManagerBot, path: string): string {
    return `http://${bot.host}:${bot.port}${path}`;
  }
}
