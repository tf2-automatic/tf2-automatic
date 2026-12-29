# bot-manager

The bot manager keeps track of many bots, and does work using any bot or a specific bot. Other applications can use it to find the address of each bot.

## Overview

![Parts of the bot-manager](../../docs/diagrams/bot-manager.svg)

An arrow means that one part uses the other, or sends something to it. The diagram is simplified.

- Bots and heartbeats: Each bot sends heartbeats. The bot-manager uses them to know which bots are running and where to find them.
- Trades: A queue of jobs to create, accept, confirm, counter, delete and refresh offers. A job runs on the bot that you choose, and waits if that bot is offline.
- Inventories: Loads inventories using the bots and caches them.
- Exchange details: Gets the items that were exchanged in an accepted trade, and uses them to update the cached inventories.
- Escrow: Gets how many days Steam holds a trade with an account, and caches the result.
- Pending assets: Shows which items an account gains and loses if its active offers are accepted.

## Prerequisites

The manager needs a RabbitMQ server, and a standalone Redis server or sentinel with `noeviction` memory policy.

## Configuration

The bot manager is configured using environment variables. Below is a list of the environment variables. The Docker image sets `NODE_ENV` to `production` and `PORT` to `3000`.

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
