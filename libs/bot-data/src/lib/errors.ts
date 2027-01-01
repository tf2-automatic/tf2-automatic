import type TradeOffer from 'steam-tradeoffer-manager/lib/classes/TradeOffer';
import { EResult } from 'steam-user';

export interface BaseHttpError {
  statusCode?: number;
  message?: string;
  error?: string;
}

export type HttpError = SteamError | BaseHttpError;

type SendCallback = NonNullable<Parameters<TradeOffer['send']>[0]>;

// Why Steam refused a trade, as named by steam-tradeoffer-manager
export type TradeErrorCause = NonNullable<
  NonNullable<Parameters<SendCallback>[0]>['cause']
>;

export interface SteamError extends BaseHttpError {
  statusCode: 500;
  message: string;
  error: 'SteamException';
  eresult?: EResult;
  details?: string;
  cause?: TradeErrorCause;
}
