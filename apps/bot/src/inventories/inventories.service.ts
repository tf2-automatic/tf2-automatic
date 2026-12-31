import {
  GoneException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { BotService } from '../bot/bot.service';
import { InventoryCallback } from 'steam-tradeoffer-manager';
import SteamID from 'steamid';
import { Inventory, InventoryPage } from '@tf2-automatic/bot-data';
import type SteamCommunity from 'steamcommunity';
import Bottleneck from 'bottleneck';
import { calculateBackoff } from '@tf2-automatic/utils';
import { RateLimitException } from '../common/exceptions/rate-limit.exception';
import { RateLimit } from '../common/rate-limit';

@Injectable()
export class InventoriesService {
  private readonly logger = new Logger(InventoriesService.name);

  private readonly manager = this.botService.getManager();
  private readonly community = this.botService.getCommunity();

  private readonly limiter = new Bottleneck({
    maxConcurrent: 1,
    minTime: 1000,
    highWater: 3,
    strategy: Bottleneck.strategy.OVERFLOW,
  });

  private readonly rateLimit = new RateLimit(
    'Backing off from loading inventories',
  );
  private attemptAt = 0;

  constructor(private readonly botService: BotService) {}

  async getInventory(
    steamid: SteamID,
    appid: number,
    contextid: number,
    tradableOnly = true,
  ): Promise<Inventory> {
    return this.schedule(() =>
      this.fetchInventory(steamid, appid, contextid, tradableOnly),
    );
  }

  async getInventoryPage(
    steamid: SteamID,
    appid: number,
    contextid: number,
    cursor?: string,
  ): Promise<InventoryPage> {
    return this.schedule(() =>
      this.fetchInventoryPage(steamid, appid, contextid, cursor),
    );
  }

  private async schedule<T>(request: () => Promise<T>): Promise<T> {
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

        return request()
          .then((result) => {
            this.rateLimit.succeeded();
            return result;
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
          return reject(this.convertError(err));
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

  private async fetchInventoryPage(
    steamid: SteamID,
    appid: number,
    contextid: number,
    cursor?: string,
  ): Promise<InventoryPage> {
    const steamid64 = steamid.getSteamID64();

    this.logger.debug(
      `Getting inventory page ${steamid64}/${appid}/${contextid}?cursor=${cursor ?? ''}...`,
    );

    let next: string | null = null;
    let refused = false;

    // The library always loads all pages, so change its request to load only one
    const community: SteamCommunity = Object.create(this.community);
    community.httpRequest = ((
      options: { uri: string; qs: object },
      callback: CallableFunction,
      source: string,
    ) =>
      this.community.httpRequest(
        options.uri,
        { ...options, qs: { ...options.qs, start_assetid: cursor } },
        (
          err?: Error | null,
          response?: unknown,
          body?: { more_items?: number; last_assetid?: string } | null,
        ) => {
          // Steam returns a 500 if the item is no longer in the inventory
          refused = cursor !== undefined && err?.message === 'HTTP error 500';

          if (!err && body?.more_items) {
            if (!body.last_assetid || body.last_assetid === cursor) {
              return callback(new Error('Malformed response'));
            }

            next = body.last_assetid;
            body.more_items = 0;
          }

          callback(err, response, body);
        },
        source,
      )) as never;

    return new Promise((resolve, reject) => {
      const callback = (
        err?: Error | null,
        items: Inventory = [],
        _currency?: unknown,
        total = 0,
      ) => {
        if (refused) {
          this.logger.warn(`Steam did not accept the cursor ${cursor}`);
          return reject(new GoneException('Steam did not accept the cursor'));
        }

        if (err) {
          return reject(this.convertError(err));
        }

        this.logger.debug(
          `Got inventory page ${steamid64}/${appid}/${contextid} with ${items.length} of ${total} items`,
        );
        resolve({ items, cursor: next, total });
      };

      community.getUserInventoryContents(
        steamid,
        appid,
        String(contextid),
        false,
        'english',
        callback,
      );
    });
  }

  private convertError(err: Error): Error {
    if (
      err.message === 'HTTP error 401' ||
      err.message === 'This profile is private.'
    ) {
      this.logger.warn(
        `Error getting inventory: ${err.message} (inventory is private)`,
      );
      return new UnauthorizedException('Inventory is private');
    }

    this.logger.warn(`Error getting inventory: ${err.message}`);

    if (err.message.startsWith('HTTP error 4') && err.message.length === 14) {
      return new HttpException(
        'Steam returned ' + err.message,
        err.message === 'HTTP error 429'
          ? HttpStatus.TOO_MANY_REQUESTS
          : HttpStatus.FAILED_DEPENDENCY,
      );
    }

    return err;
  }
}
