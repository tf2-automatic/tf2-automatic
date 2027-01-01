import {
  EventsConfig,
  LockConfig,
  Redis,
  getEnvOrThrow,
  getEnvWithDefault,
  getEventsConfig,
  getLockConfig,
  getRelayConfig,
} from '@tf2-automatic/config';

export interface RelayConfig {
  leaderTimeout: number;
  leaderRenewTimeout: number;
}

export interface RateLimitConfig {
  backoff: number;
  maxBackoff: number;
}

export interface Config {
  port: number;
  keepAliveTimeout: number;
  redis: Redis.Config;
  events: EventsConfig;
  relay: RelayConfig;
  locking: LockConfig;
  // The keys are the names of the queues
  rateLimits: Record<string, RateLimitConfig>;
  rateLimitJitter: number;
}

export default (): Config => {
  return {
    port: getEnvOrThrow('PORT', 'integer'),
    keepAliveTimeout: getEnvWithDefault('KEEP_ALIVE_TIMEOUT', 'integer', 60000),
    redis: Redis.getConfig(),
    events: getEventsConfig(),
    relay: getRelayConfig(),
    locking: getLockConfig(),
    rateLimitJitter: getEnvWithDefault('RATE_LIMIT_JITTER', 'float', 0.2),
    rateLimits: {
      inventories: {
        backoff: getEnvWithDefault(
          'INVENTORY_RATE_LIMIT_BACKOFF',
          'integer',
          60000,
        ),
        maxBackoff: getEnvWithDefault(
          'INVENTORY_RATE_LIMIT_MAX_BACKOFF',
          'integer',
          180000,
        ),
      },
      escrow: {
        backoff: getEnvWithDefault(
          'ESCROW_RATE_LIMIT_BACKOFF',
          'integer',
          30000,
        ),
        maxBackoff: getEnvWithDefault(
          'ESCROW_RATE_LIMIT_MAX_BACKOFF',
          'integer',
          60000,
        ),
      },
    },
  };
};
