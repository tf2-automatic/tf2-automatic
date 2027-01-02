import { Listing } from './listings';

export const NOTIFICATIONS_BASE_URL = '/notifications';
export const NOTIFICATIONS_PATH = '/:steamid';
export const NOTIFICATIONS_REFRESH_PATH = `${NOTIFICATIONS_PATH}/refresh`;

export const NOTIFICATIONS_FULL_PATH =
  NOTIFICATIONS_BASE_URL + NOTIFICATIONS_PATH;
export const NOTIFICATIONS_REFRESH_FULL_PATH =
  NOTIFICATIONS_BASE_URL + NOTIFICATIONS_REFRESH_PATH;

export interface Notification {
  id: string;
  steamid: string;
  lastMoved: number;
  type: number;
  bundle?: unknown;
  contents: {
    subject: string;
    message: string;
  };
}

export interface ListingNotification extends Notification {
  type: 27;
  bundle: {
    listing: Listing;
    reason: string;
  };
}
