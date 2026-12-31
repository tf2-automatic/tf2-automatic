import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { BotService } from '../bot/bot.service';
import { InventoryCallback } from 'steam-tradeoffer-manager';
import SteamID from 'steamid';
import { Inventory } from '@tf2-automatic/bot-data';
import Bottleneck from 'bottleneck';
import { calculateBackoff } from '@tf2-automatic/utils';
import { RateLimitException } from '../common/exceptions/rate-limit.exception';
import { RateLimit } from '../common/rate-limit';

// Steam can block an IP for minutes. Inventory jobs in bot-manager must live longer than this
const MAX_RATE_LIMIT_BACKOFF_MS = 3 * 60 * 1000;

@Injectable()
export class InventoriesService {
  private readonly logger = new Logger(InventoriesService.name);

  private readonly manager = this.botService.getManager();

  // BotService spaces the requests
  private readonly limiter = new Bottleneck({
    maxConcurrent: 1,
    highWater: 3,
    strategy: Bottleneck.strategy.OVERFLOW,
  });

  private readonly rateLimit = new RateLimit(
    'Backing off from loading inventories',
    MAX_RATE_LIMIT_BACKOFF_MS,
  );
  private attemptAt = 0;

  constructor(private readonly botService: BotService) {}

  async getInventory(
    steamid: SteamID,
    appid: number,
    contextid: number,
    tradableOnly = true,
  ): Promise<Inventory> {
    // Refuse right away instead of after the requests in the queue
    this.rateLimit.throwIfLimited();

    return this.limiter
      .schedule(async () => {
        // Steam may have rate limited us while this request was in the queue
        this.rateLimit.throwIfLimited();

        const difference = this.attemptAt - Date.now();
        if (difference > 0) {
          await new Promise((resolve) => {
            setTimeout(resolve, difference);
          });
        }

        return this.fetchInventory(steamid, appid, contextid, tradableOnly)
          .then((inventory) => {
            this.rateLimit.succeeded();
            return inventory;
          })
          .catch((err) => {
            if (err instanceof UnauthorizedException) {
              this.rateLimit.succeeded();
              throw err;
            }

            const error = this.rateLimit.failed(err);
            if (!(error instanceof RateLimitException)) {
              this.attemptAt =
                Date.now() + calculateBackoff(this.rateLimit.getFailures());
            }

            throw error;
          });
      })
      .catch((err) => {
        if (err instanceof Bottleneck.BottleneckError) {
          throw new HttpException(
            'Too many pending requests to load an inventory',
            429,
          );
        }

        throw err;
      });
  }

  private async fetchInventory(
    steamid: SteamID,
    appid: number,
    contextid: number,
    tradableOnly = true,
  ): Promise<Inventory> {
    return new Promise((resolve, reject) => {
      this.logger.debug(
        `Getting inventory ${steamid}/${appid}/${contextid}?tradableOnly=${tradableOnly}...`,
      );

      const callback: InventoryCallback = (err, items) => {
        const inventory = items as unknown as Inventory;

        if (err) {
          if (
            err.message === 'HTTP error 401' ||
            err.message === 'This profile is private.'
          ) {
            this.logger.warn(
              `Error getting inventory: ${err.message} (inventory is private)`,
            );
            return reject(new UnauthorizedException('Inventory is private'));
          }

          this.logger.warn(`Error getting inventory: ${err.message}`);

          if (
            err.message.startsWith('HTTP error 4') &&
            err.message.length === 14
          ) {
            return reject(
              new HttpException(
                'Steam returned ' + err.message,
                err.message === 'HTTP error 429'
                  ? HttpStatus.TOO_MANY_REQUESTS
                  : HttpStatus.FAILED_DEPENDENCY,
              ),
            );
          }

          return reject(err);
        }

        this.logger.debug(
          `Got inventory ${steamid}/${appid}/${contextid} with ${inventory.length} items`,
        );
        resolve(inventory);
      };

      if (steamid.getSteamID64() === this.botService.getSteamID64()) {
        this.manager.getInventoryContents(
          appid,
          contextid,
          tradableOnly,
          callback,
        );
      } else {
        this.manager.getUserInventoryContents(
          steamid,
          appid,
          contextid,
          tradableOnly,
          callback,
        );
      }
    });
  }
}
