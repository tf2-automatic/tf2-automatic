import { HttpError, Inventory } from '@tf2-automatic/bot-data';
import { JobData } from '@tf2-automatic/queue';

export interface InventoryJobOptions {
  steamid64: string;
  appid: number;
  contextid: string;
  ttl?: number;
  tradableOnly?: boolean;
}

export interface InventoryJobState {
  botsAttempted?: Record<string, number>;
}

export type InventoryJobData = JobData<InventoryJobOptions, InventoryJobState>;

export interface InventoryErrorData {
  error: HttpError;
  result: null;
}

export interface InventoryResultData {
  result: Inventory;
  error: null;
}

export type InventoryResult = (InventoryErrorData | InventoryResultData) & {
  timestamp: number;
  bot: string;
  ttl?: number;
};

export type InventoryData = {
  timestamp: number;
  error?: Buffer;
  bot: string;
} & {
  [key: `item:${string}`]: Buffer;
};

// How far a job is with loading an inventory page by page
export interface InventoryProgress {
  // When the job was created, because another job must start from the first page
  job: number;
  // When the first page started to load
  timestamp: number;
  bot: string;
  cursor: string;
  pages: number;
  // Failed attempts to load the next page
  failures: number;
}

export interface InventoryIdentifier {
  steamid64: string;
  appid: number;
  contextid: string;
}
