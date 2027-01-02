export const INVENTORIES_BASE_URL = '/inventories';
const INVENTORY_PATH = '/:steamid';
export const INVENTORY_STATUS_PATH = `${INVENTORY_PATH}/status`;
export const INVENTORY_REFRESH_PATH = `${INVENTORY_PATH}/refresh`;

export const INVENTORY_FULL_PATH = INVENTORIES_BASE_URL + INVENTORY_PATH;
export const INVENTORY_STATUS_FULL_PATH =
  INVENTORIES_BASE_URL + INVENTORY_STATUS_PATH;
export const INVENTORY_REFRESH_FULL_PATH =
  INVENTORIES_BASE_URL + INVENTORY_REFRESH_PATH;

export interface InventoryStatus {
  // The current time according to backpack.tf
  current_time: number;
  // The last time the status changed
  last_update: number;
  // The last time the inventory was refreshed
  timestamp: number;
  // The next time the inventory needs to be updated
  next_update: number;
  // The minimum time in seconds between inventory refreshes
  refresh_interval: number;
}

export interface RefreshInventory {
  time?: number;
}
