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
import { Inventory, InventoryPage, Item } from '@tf2-automatic/bot-data';
import CEconItem from 'steamcommunity/classes/CEconItem';
import Bottleneck from 'bottleneck';
import { calculateBackoff } from '@tf2-automatic/utils';
import { RateLimitException } from '../common/exceptions/rate-limit.exception';
import { RateLimit } from '../common/rate-limit';

// The most that Steam allows
const PAGE_SIZE = 1000;

// The types do not have the last argument
const EconItem = CEconItem as unknown as new (
  item: unknown,
  description: unknown,
  contextid: number,
  assetProperties: unknown,
) => Item;

interface SteamAsset {
  assetid: string;
  classid: string;
  instanceid?: string;
  currencyid?: string;
}

interface SteamInventoryResponse {
  success?: number;
  error?: string;
  Error?: string;
  assets?: SteamAsset[];
  descriptions?: { classid: string; instanceid?: string }[];
  asset_properties?: { assetid: string; asset_properties: unknown }[];
  more_items?: number;
  last_assetid?: string;
  total_inventory_count?: number;
}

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

  // Does the same as getUserInventoryContents in steamcommunity, but for one page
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

    const body = await new Promise<SteamInventoryResponse | null>(
      (resolve, reject) => {
        this.community.httpRequest(
          `https://steamcommunity.com/inventory/${steamid64}/${appid}/${contextid}`,
          {
            headers: {
              Referer: `https://steamcommunity.com/profiles/${steamid64}/inventory`,
            },
            qs: { l: 'english', count: PAGE_SIZE, start_assetid: cursor },
            json: true,
          },
          (
            err: Error | null,
            _response?: unknown,
            body?: SteamInventoryResponse | null,
          ) => {
            if (!err) {
              return resolve(body ?? null);
            }

            if (err.message === 'HTTP error 403' && body === null) {
              // Our own inventory is never private to us
              if (steamid64 === this.botService.getSteamID64()) {
                this.community.emit('sessionExpired', err);
              }

              return reject(
                this.convertError(new Error('This profile is private.')),
              );
            }

            // Steam returns this if the item is no longer in the inventory
            if (err.message === 'HTTP error 500' && cursor) {
              this.logger.warn(
                `Error getting inventory page: Steam did not accept the cursor ${cursor}`,
              );
              return reject(
                new GoneException('Steam did not accept the cursor'),
              );
            }

            const message =
              err.message === 'HTTP error 500' ? body?.error : undefined;
            reject(this.convertError(message ? new Error(message) : err));
          },
          'steamcommunity',
        );
      },
    );

    const page = this.parsePage(body, appid, contextid, cursor);

    this.logger.debug(
      `Got inventory page ${steamid64}/${appid}/${contextid} with ${page.items.length} of ${page.total} items`,
    );

    return page;
  }

  private parsePage(
    body: SteamInventoryResponse | null,
    appid: number,
    contextid: number,
    cursor?: string,
  ): InventoryPage {
    const total = body?.total_inventory_count ?? 0;

    // Steam leaves out the assets if a CS2 inventory has no visible items
    if (
      body?.success &&
      (body.total_inventory_count === 0 ||
        (Number(appid) === 730 && !body.assets))
    ) {
      return { items: [], cursor: null, total };
    }

    const next = body?.more_items ? body.last_assetid : null;

    if (
      !body?.success ||
      !body.assets ||
      !body.descriptions ||
      next === undefined ||
      // The same page would load forever
      (next !== null && next === cursor)
    ) {
      throw this.convertError(
        new Error(body?.error || body?.Error || 'Malformed response'),
      );
    }

    const getKey = (item: { classid: string; instanceid?: string }) =>
      `${item.classid}_${item.instanceid || '0'}`;

    const descriptions = new Map(
      body.descriptions.map((description) => [
        getKey(description),
        description,
      ]),
    );
    const properties = new Map(
      body.asset_properties?.map((entry) => [
        entry.assetid,
        entry.asset_properties,
      ]),
    );

    const items: Inventory = [];
    body.assets.forEach((asset, index) => {
      if (asset.currencyid) {
        return;
      }

      items.push(
        new EconItem(
          { ...asset, pos: index + 1 },
          descriptions.get(getKey(asset)),
          contextid,
          properties.get(asset.assetid) ?? null,
        ),
      );
    });

    return { items, cursor: next, total };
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
