export const LISTINGS_BASE_URL = '/listings';
export const DESIRED_LISTINGS_PATH = '/:steamid/desired';
export const CURRENT_LISTINGS_PATH = '/:steamid/current';
export const CURRENT_LISTINGS_REFRESH_PATH = `${CURRENT_LISTINGS_PATH}/refresh`;
export const LISTING_LIMITS_PATH = '/:steamid/limits';
export const LISTING_LIMITS_REFRESH_PATH = `${LISTING_LIMITS_PATH}/refresh`;

export const DESIRED_LISTINGS_FULL_PATH =
  LISTINGS_BASE_URL + DESIRED_LISTINGS_PATH;
export const CURRENT_LISTINGS_FULL_PATH =
  LISTINGS_BASE_URL + CURRENT_LISTINGS_PATH;
export const CURRENT_LISTINGS_REFRESH_FULL_PATH =
  LISTINGS_BASE_URL + CURRENT_LISTINGS_REFRESH_PATH;
export const LISTING_LIMITS_FULL_PATH = LISTINGS_BASE_URL + LISTING_LIMITS_PATH;
export const LISTING_LIMITS_REFRESH_FULL_PATH =
  LISTINGS_BASE_URL + LISTING_LIMITS_REFRESH_PATH;

export interface ListingCurrencies {
  keys?: number;
  metal?: number;
}

export interface AddListing {
  // An item object of either the v1 or v2 format of the item you want to buy
  item?: {
    quantity?: number;
  };
  // The assetid of the item you want to sell
  id?: string;
  currencies: ListingCurrencies;
  details?: string;
}

export interface RemoveListing {
  item?: object;
  id?: string;
  hash?: string;
}

export interface CreateDesiredListing {
  listing: AddListing;
  priority?: number;
  force?: boolean;
}

export enum ListingError {
  // Item does not exist in the agent's inventory on backpack.tf
  ItemDoesNotExist = 'ITEM_DOES_NOT_EXIST',
  // Item is not valid (missing properties, wrong values, etc.)
  InvalidItem = 'INVALID_ITEM',
  // Invalid currencies (missing price, negative price, etc.)
  InvalidCurrencies = 'MISSING_PRICE',
  // The cap was exceeded and the listing was not made
  CapExceeded = 'CAP_EXCEEDED',
  // The listing was made but multiple desired listings results in the same listing
  DuplicateListing = 'DUPLICATE_LISTING',
  // The listing was not made and the reason is unknown
  Unknown = 'UNKNOWN',
}

export interface DesiredListing {
  hash: string;
  id: string | null;
  steamid64: string;
  listing: AddListing;
  priority?: number;
  error?: ListingError;
  errorMessage?: string;
  lastAttemptedAt?: number;
  updatedAt: number;
}

export interface Listing {
  id: string;
  item: {
    quantity?: number;
  };
  archived: boolean;
  listedAt: number;
  bumpedAt: number;
  currencies: {
    keys?: number;
    metal?: number;
  };
  details?: string;
}

export interface ListingLimits {
  // How many listings can be created
  cap: number;
  // How many listings are currently created
  used: number;
  // How many listings can be promoted
  promoted: number;
  // When the limits were last updated
  updatedAt: number;
}
