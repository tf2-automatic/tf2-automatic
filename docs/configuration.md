# Configuration

You configure the applications using environment variables. This page describes the variables that more than one application uses. The README of each application describes the other variables, and says which sections of this page the application needs:

- [bot](../apps/bot/README.md#configuration)
- [bot-manager](../apps/bot-manager/README.md#configuration)
- [item-service](../apps/item-service/README.md#configuration)
- [bptf-manager](../apps/bptf-manager/README.md#configuration)

## General

| Environment variable | Description | Required | Default |
|---|---|---|---|
| NODE_ENV | `development`, `production` or `test`. The Docker image sets it to `production` | Yes |  |
| PORT | Port of the HTTP API. The Docker image sets it to `3000` | Yes |  |
| KEEP_ALIVE_TIMEOUT | Milliseconds that an idle HTTP connection stays open. Use `0` to never close it | No | 1 minute (never closed for the bot) |

## RabbitMQ

The applications publish their [events](events.md) to RabbitMQ.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| EVENTS_TYPE | How events are published. Can only be `rabbitmq` | No | `rabbitmq` |
| RABBITMQ_HOST | Address of the RabbitMQ server | Yes |  |
| RABBITMQ_PORT | Port of the RabbitMQ server | Yes |  |
| RABBITMQ_USERNAME | Username to authenticate with the RabbitMQ server | Yes |  |
| RABBITMQ_PASSWORD | Password to authenticate with the RabbitMQ server | Yes |  |
| RABBITMQ_VHOST | Virtual host to use with the RabbitMQ server. Can be empty | Yes |  |

## Redis

Redis must use the `noeviction` memory policy. With other policies, Redis deletes keys when its memory is full, and this can break the applications.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| REDIS_TYPE | Type of the Redis server (`standalone` or `sentinel`) | No | `standalone` |
| REDIS_HOST | Address of the Redis server | If `REDIS_TYPE` is `standalone` |  |
| REDIS_PORT | Port of the Redis server | If `REDIS_TYPE` is `standalone` |  |
| REDIS_SENTINELS | Comma-separated URLs of the sentinels, for example `redis://sentinel-1:26379,redis://sentinel-2:26379` | If `REDIS_TYPE` is `sentinel` |  |
| REDIS_SENTINEL_NAME | Name of the master group in the sentinels | If `REDIS_TYPE` is `sentinel` |  |
| REDIS_PASSWORD | Password to authenticate with the Redis server. With sentinel, it is the password of the sentinels | No |  |
| REDIS_DB | Number of the Redis database to use | No |  |
| REDIS_KEY_PREFIX | A prefix for all keys saved in Redis. The name of the application is added after it | No | `tf2-automatic` |

## Storage

The storage is a local folder or an S3 compatible bucket. The item-service only supports S3.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| STORAGE_TYPE | Type of storage (`local` or `s3`) | Yes |  |
| STORAGE_LOCAL_PATH | Full path to the folder where files are saved | If `STORAGE_TYPE` is `local` |  |
| STORAGE_S3_ENDPOINT | Endpoint of the S3 service | If `STORAGE_TYPE` is `s3` |  |
| STORAGE_S3_PORT | Port of the S3 service | If `STORAGE_TYPE` is `s3` |  |
| STORAGE_S3_USE_SSL | `true` to use SSL for the connection to the S3 service | If `STORAGE_TYPE` is `s3` |  |
| STORAGE_S3_PATH | Path inside the S3 bucket where files are saved | If `STORAGE_TYPE` is `s3` |  |
| STORAGE_S3_BUCKET | Name of the S3 bucket | If `STORAGE_TYPE` is `s3` |  |
| STORAGE_S3_ACCESS_KEY_ID | Access key used to authenticate with the S3 service | If `STORAGE_TYPE` is `s3` |  |
| STORAGE_S3_SECRET_ACCESS_KEY | Secret key used to authenticate with the S3 service | If `STORAGE_TYPE` is `s3` |  |
| STORAGE_READ_CONCURRENCY | Maximum number of files read at the same time | No | 64 |
| STORAGE_WRITE_CONCURRENCY | Maximum number of files written at the same time | No | 64 |

## Leader election

If you run more than one instance of the same application, one of them is the leader. The leader publishes the events that are saved in Redis.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| LEADER_TIMEOUT | Milliseconds before another instance can become the leader if the leader stops responding. Use at least 1000 | No | 5000 |
| LEADER_RENEW_TIMEOUT | Milliseconds between attempts to become the leader. Use at least 2000 | No | 10000 |

## Locks

Locks in Redis prevent two processes from changing the same data at the same time. The default values are usually fine.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| LOCK_DURATION_MULTIPLIER | Whole number that all lock durations are multiplied by | No | 1 |
| LOCK_DURATION_SHORT | Milliseconds that a short lock is held before it is extended or expires | No | 2000 |
| LOCK_DURATION_MEDIUM | Milliseconds that a medium lock is held before it is extended or expires | No | 5000 |
| LOCK_DURATION_LONG | Milliseconds that a long lock is held before it is extended or expires | No | 10000 |
| LOCK_DRIFT_FACTOR | Part of the lock duration that is reserved for clock drift | No | 0.01 |
| LOCK_RETRY_COUNT | Number of times to try again when a lock is taken. Use `-1` for no limit | No | 10 |
| LOCK_RETRY_DELAY | Milliseconds between attempts to get a lock | No | 200 |
| LOCK_RETRY_JITTER | Maximum milliseconds that are randomly added to or removed from the retry delay | No | 100 |
| LOCK_AUTOMATIC_EXTENSION_THRESHOLD | How long before a lock expires it is extended, in milliseconds. Must be at least 100 less than the lock durations | No | 500 |
