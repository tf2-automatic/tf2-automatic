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

The item service is configured using environment variables. Below is a list of the environment variables.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| NODE_ENV | `development`, `production` or `test`. The Docker image sets it to `production` | Yes |  |
| PORT | Port of the HTTP API. The Docker image sets it to `3000` | Yes |  |
| KEEP_ALIVE_TIMEOUT | Milliseconds that an idle HTTP connection stays open | No | 1 minute |
| EVENTS_TYPE | How events are published. Can only be "rabbitmq" | No | `rabbitmq` |
| RABBITMQ_HOST | Address of the RabbitMQ server | Yes |  |
| RABBITMQ_PORT | Port of the RabbitMQ server | Yes |  |
| RABBITMQ_USERNAME | Username to authenticate with the RabbitMQ server | Yes |  |
| RABBITMQ_PASSWORD | Password to authenticate with the RabbitMQ server | Yes |  |
| RABBITMQ_VHOST | Virtual host to use with the RabbitMQ server. Can be empty | Yes |  |
| REDIS_TYPE | Type of the Redis server (standalone or sentinel) | No | `standalone` |
| REDIS_HOST | Address of the Redis server | If "standalone" Redis type |  |
| REDIS_PORT | Port of the Redis server | If "standalone" Redis type |  |
| REDIS_SENTINELS | Comma-separated URLs of the sentinels, for example `redis://sentinel-1:26379,redis://sentinel-2:26379` | If "sentinel" Redis type |  |
| REDIS_SENTINEL_NAME | Name of the master group in the sentinels | If "sentinel" Redis type |  |
| REDIS_PASSWORD | Password to authenticate with the Redis server. With sentinel, it is the password of the sentinels | No |  |
| REDIS_DB | Database to use with the Redis server | No |  |
| REDIS_KEY_PREFIX | A prefix for all keys saved in Redis. The name of the application is added after it | No | `tf2-automatic` |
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

### Leader election

If you run more than one instance of the item service, one of them is the leader. The leader publishes the events that are saved in Redis.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| LEADER_TIMEOUT | Milliseconds before another instance can become the leader if the leader stops responding. The minimum is 1000 | No | 5000 |
| LEADER_RENEW_TIMEOUT | Milliseconds between attempts to become the leader. The minimum is 2000 | No | 10000 |

### Locks

Locks in Redis prevent two processes from changing the same data at the same time. The default values are usually fine.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| LOCK_DURATION_MULTIPLIER | Number that all lock durations are multiplied by | No | 1 |
| LOCK_DURATION_SHORT | Milliseconds that a short lock is held before it is extended or expires | No | 2000 |
| LOCK_DURATION_MEDIUM | Milliseconds that a medium lock is held before it is extended or expires | No | 5000 |
| LOCK_DURATION_LONG | Milliseconds that a long lock is held before it is extended or expires | No | 10000 |
| LOCK_DRIFT_FACTOR | Part of the lock duration that is reserved for clock drift | No | 0.01 |
| LOCK_RETRY_COUNT | Number of times to try again when a lock is taken. Use `-1` for no limit | No | 10 |
| LOCK_RETRY_DELAY | Milliseconds between attempts to get a lock | No | 200 |
| LOCK_RETRY_JITTER | Maximum milliseconds that are randomly added to or removed from the retry delay | No | 100 |
| LOCK_AUTOMATIC_EXTENSION_THRESHOLD | Milliseconds before a lock expires that it is extended. Must be at least 100 less than the lock durations | No | 500 |
