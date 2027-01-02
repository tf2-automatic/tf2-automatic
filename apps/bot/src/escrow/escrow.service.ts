import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { BotService } from '../bot/bot.service';
import SteamID from 'steamid';
import { FriendsService } from '../friends/friends.service';
import { TradesService } from '../trades/trades.service';
import { ETradeOfferState } from 'steam-tradeoffer-manager';
import ActualTradeOffer from 'steam-tradeoffer-manager/lib/classes/TradeOffer';
import { RateLimitException } from '../common/exceptions/rate-limit.exception';
import { RateLimit } from '../common/rate-limit';

const SECONDS_PER_DAY = 24 * 60 * 60;
// Leaves time for the trade offer page before bot-manager stops waiting
const WEBAPI_TIMEOUT_MS = 3000;

interface TradeHold {
  escrow_end_duration_seconds?: number;
}

interface TradeHoldDurationsResponse {
  response?: {
    my_escrow?: TradeHold;
    their_escrow?: TradeHold;
    both_escrow?: TradeHold;
  };
}

interface ManagerWithApiCall {
  _apiCall(
    httpMethod: 'GET',
    method: string,
    version: number,
    input: Record<string, string>,
    callback: (err: Error | null, body?: TradeHoldDurationsResponse) => void,
  ): void;
}

@Injectable()
export class EscrowService {
  private readonly logger = new Logger(EscrowService.name);
  private readonly manager = this.botService.getManager();

  // We do not know if Steam shares its limit between the two, so keep them apart
  private readonly webApiLimit = new RateLimit(
    'Backing off from the escrow WebAPI',
  );
  private readonly pageLimit = new RateLimit(
    'Backing off from the trade offer page',
  );

  constructor(
    private readonly botService: BotService,
    private readonly friendsService: FriendsService,
    private readonly tradesService: TradesService,
  ) {}

  private async getOffer(steamid: SteamID, token?: string, offerId?: string) {
    if (offerId) {
      const offer = await this.tradesService.getActualOffer(offerId);
      if (offer.isOurOffer) {
        throw new BadRequestException('Offer was made by us');
      }

      if (offer.partner.getSteamID64() !== steamid.getSteamID64()) {
        throw new BadRequestException(
          'Partner steamid does not match provided steamid',
        );
      }

      if (offer.state !== ETradeOfferState.Active) {
        throw new BadRequestException('Offer is no longer active');
      }
      return offer;
    }

    if (!token) {
      const isFriend = await this.friendsService.isFriend(steamid);
      if (!isFriend) {
        throw new BadRequestException(
          'Token is required when not friends with the user',
        );
      }
    }

    return this.manager.createOffer(steamid, token);
  }

  async getEscrowDuration(
    steamid: SteamID,
    token?: string,
    offerId?: string,
  ): Promise<number> {
    const offer = await this.getOffer(steamid, token, offerId);

    this.tradesService.assertNotSelf(steamid);

    let webApiError: unknown;

    // Steam needs a token or a friend, and an offer alone tells us neither
    if (token || !offerId) {
      try {
        return await this.getTradeHoldDays(steamid, token);
      } catch (err) {
        webApiError = err;
        this.logger.warn(
          `Failed to get escrow from the WebAPI, using the trade offer page: ${(err as Error).message}`,
        );
      }
    }

    try {
      return await this.getPageDays(offer);
    } catch (err) {
      // If both are rate limited, the first one that ends is enough
      if (
        err instanceof RateLimitException &&
        webApiError instanceof RateLimitException &&
        webApiError.retryAfter < err.retryAfter
      ) {
        throw webApiError;
      }

      throw err;
    }
  }

  private async getPageDays(offer: ActualTradeOffer): Promise<number> {
    this.pageLimit.throwIfLimited();

    try {
      const { me, them } = await this.tradesService.getUserDetails(offer);
      this.pageLimit.succeeded();

      const days = Math.max(me.escrowDays, them.escrowDays);
      if (!Number.isFinite(days)) {
        throw new BadGatewayException(
          'Trade offer page is missing a trade hold duration',
        );
      }

      return days;
    } catch (err) {
      // Steam answered, but the answer is about the user
      if (
        err instanceof BadRequestException ||
        err instanceof UnauthorizedException
      ) {
        this.pageLimit.succeeded();
        throw err;
      }

      throw this.pageLimit.failed(err);
    }
  }

  private async getTradeHoldDays(
    steamid: SteamID,
    token?: string,
  ): Promise<number> {
    this.webApiLimit.throwIfLimited();

    const { my_escrow, their_escrow, both_escrow } =
      await this.getTradeHoldDurations(steamid, token).catch((err) => {
        throw this.webApiLimit.failed(err);
      });
    this.webApiLimit.succeeded();

    const holds = [my_escrow, their_escrow];
    if (both_escrow) {
      holds.push(both_escrow);
    }

    const seconds = holds.map(
      (hold) => hold?.escrow_end_duration_seconds ?? -1,
    );

    // An unknown duration must never count as no escrow
    if (!seconds.every((value) => Number.isFinite(value) && value >= 0)) {
      throw new Error('Response is missing a trade hold duration');
    }

    return Math.ceil(Math.max(...seconds) / SECONDS_PER_DAY);
  }

  private getTradeHoldDurations(
    steamid: SteamID,
    token?: string,
  ): Promise<NonNullable<TradeHoldDurationsResponse['response']>> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Timed out')),
        WEBAPI_TIMEOUT_MS,
      );

      // Not in the types, but it handles the proxy, credentials and errors
      (this.manager as unknown as ManagerWithApiCall)._apiCall(
        'GET',
        'GetTradeHoldDurations',
        1,
        {
          steamid_target: steamid.getSteamID64(),
          ...(token && { trade_offer_access_token: token }),
        },
        (err, body) => {
          clearTimeout(timeout);
          if (err?.message === 'HTTP error 429') {
            return reject(
              new HttpException(
                'Steam returned ' + err.message,
                HttpStatus.TOO_MANY_REQUESTS,
              ),
            );
          }

          if (err) {
            return reject(err);
          }

          resolve(body?.response ?? {});
        },
      );
    });
  }
}
