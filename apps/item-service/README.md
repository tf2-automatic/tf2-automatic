# item-service

The item service loads the TF2 schema, converts inventories to a common format, and stores item prices.

## Overview

![Parts of the item-service](../../docs/diagrams/item-service.svg)

An arrow means that one part uses the other, or sends something to it. The diagram is simplified.

- Schema: Gets the TF2 schema from Steam, updates it when TF2 has a new version, and has an API to look up items, qualities, effects, paints and more.
- Inventories: Gets inventories from the bot-manager and the bots, and converts the items to the common format using the schema. Caches the result.
- Prices: Stores prices that are added using the API. A price can be for a type of item or for one specific item.
- Bots: Finds running bots using the bot-manager, and sends requests to them.

## Prerequisites

The service needs a standalone Redis server or sentinel with `noeviction` memory policy, a RabbitMQ server, an S3 compatible bucket, and the [bot-manager](../bot-manager).

## Configuration

The item service is configured using environment variables. Below is a list of the environment variables. The Docker image sets `NODE_ENV` to `production` and `PORT` to `3000`.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| NODE_ENV | Environment that the application runs in (development, production or test) | Yes |  |
| PORT | Port of the HTTP API | Yes |  |
| KEEP_ALIVE_TIMEOUT | Milliseconds an idle HTTP connection is kept open | No | 60000 |
| EVENTS_TYPE | How events should be published, can only be "rabbitmq" right now | No | `rabbitmq` |
| RABBITMQ_HOST | Address of the RabbitMQ server | Yes |  |
| RABBITMQ_PORT | Port of the RabbitMQ server | Yes |  |
| RABBITMQ_USERNAME | Username to authenticate with the RabbitMQ server | Yes |  |
| RABBITMQ_PASSWORD | Password to authenticate with the RabbitMQ server | Yes |  |
| RABBITMQ_VHOST | Virtual host to use with the RabbitMQ server | Yes |  |
| REDIS_TYPE | Type of Redis setup (standalone or sentinel) | No | `standalone` |
| REDIS_HOST | Address of the Redis server | If "standalone" Redis type |  |
| REDIS_PORT | Port of the Redis server | If "standalone" Redis type |  |
| REDIS_SENTINELS | Comma-separated list of sentinel URLs, for example `redis://sentinel1:26379,redis://sentinel2:26379` | If "sentinel" Redis type |  |
| REDIS_SENTINEL_NAME | Name of the group of Redis servers that the sentinels monitor | If "sentinel" Redis type |  |
| REDIS_PASSWORD | Password to authenticate with the Redis server, or with the sentinels if "sentinel" Redis type | No |  |
| REDIS_DB | Database to use with the Redis server | No |  |
| REDIS_KEY_PREFIX | A prefix for all keys saved in Redis. The name of the application is added after it | No | `tf2-automatic` |
| LEADER_TIMEOUT | Milliseconds before another instance can take over publishing events from an instance that stopped responding | No | 5000 |
| LEADER_RENEW_TIMEOUT | Milliseconds between attempts to become the instance that publishes events | No | 10000 |
| LOCK_DURATION_MULTIPLIER | Number that all lock durations are multiplied by | No | 1 |
| LOCK_DURATION_SHORT | Milliseconds a short lock is held before it expires or is extended | No | 2000 |
| LOCK_DURATION_MEDIUM | Milliseconds a medium lock is held before it expires or is extended | No | 5000 |
| LOCK_DURATION_LONG | Milliseconds a long lock is held before it expires or is extended | No | 10000 |
| LOCK_DRIFT_FACTOR | Fraction of the lock duration that is subtracted to allow for clock drift | No | 0.01 |
| LOCK_RETRY_COUNT | Number of times to retry getting a lock | No | 10 |
| LOCK_RETRY_DELAY | Milliseconds between attempts to get a lock | No | 200 |
| LOCK_RETRY_JITTER | Maximum milliseconds randomly added to or subtracted from the retry delay | No | 100 |
| LOCK_AUTOMATIC_EXTENSION_THRESHOLD | Milliseconds left of a lock when it is extended automatically | No | 500 |
| STORAGE_TYPE | Type of storage the app will use (only s3) | Yes |  |
| STORAGE_S3_ENDPOINT | Endpoint of the S3 service | If "s3" storage type |  |
| STORAGE_S3_PORT | Port of the S3 service | If "s3" storage type |  |
| STORAGE_S3_USE_SSL | If the connection to the S3 service should use SSL | If "s3" storage type |  |
| STORAGE_S3_PATH | Path to storage directory inside S3 bucket | If "s3" storage type |  |
| STORAGE_S3_BUCKET | Name of the S3 bucket | If "s3" storage type |  |
| STORAGE_S3_ACCESS_KEY_ID | Access key used to authenticate with S3 service | If "s3" storage type |  |
| STORAGE_S3_SECRET_ACCESS_KEY | Secret key used to authenticate with S3 service | If "s3" storage type |  |
| STORAGE_READ_CONCURRENCY | Maximum number of files read at the same time | No | 64 |
| STORAGE_WRITE_CONCURRENCY | Maximum number of files written at the same time | No | 64 |
| BOT_MANAGER_URL | URL of the bot-manager | Yes |  |
| SCHEMA_UPDATE_TIMEOUT | Milliseconds after a schema check before the schema is checked again | No | 5 minutes |
| SCHEMA_LIMITER_DURATION | Minimum milliseconds between requests that fetch the schema | No | 1000 |
