import { Redis, getEventRules, getLockRules } from '@tf2-automatic/config';
import Joi from 'joi';

const rules = {
  NODE_ENV: Joi.string().valid('development', 'production', 'test').required(),
  PORT: Joi.number().required(),
  ...getEventRules(),
  ...Redis.getRules(),
  ...getLockRules(),
  LEADER_TIMEOUT: Joi.number().integer().optional().min(1000),
  LEADER_RENEW_TIMEOUT: Joi.number().integer().optional().min(2000),
  RATE_LIMIT_JITTER: Joi.number().optional().min(0).max(1),
  INVENTORY_RATE_LIMIT_BACKOFF: Joi.number().integer().optional().min(1000),
  INVENTORY_RATE_LIMIT_MAX_BACKOFF: Joi.number().integer().optional().min(1000),
  ESCROW_RATE_LIMIT_BACKOFF: Joi.number().integer().optional().min(1000),
  ESCROW_RATE_LIMIT_MAX_BACKOFF: Joi.number().integer().optional().min(1000),
};

const validation = Joi.object(rules);

export { validation };
