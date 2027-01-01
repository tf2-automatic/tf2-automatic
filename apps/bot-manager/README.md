# bot-manager

The bot-manager keeps track of all bots, and uses them to send trades and load inventories. Other applications can use it to find the address of each bot.

## Features

- Keep track of which bots are running and where to find them.
- Queue jobs to create, accept, confirm, counter, delete and refresh offers. If the bot is offline, the job waits for a limited time.
- Load inventories using any running bot, and cache them. Cached inventories are updated when items are traded.
- Get how many days Steam holds a trade with an account, and cache the result.
- Show which items an account gains and loses if its active offers are accepted.

## API

To see the Swagger documentation of the HTTP API, run the application and open `/docs` on its port.

## Prerequisites

The bot-manager needs a RabbitMQ server and a Redis server. The Redis server can be standalone or use sentinel, and must use the `noeviction` memory policy.

## Configuration

You configure the bot-manager using environment variables. It uses the shared variables for [general](../../docs/configuration.md#general), [RabbitMQ](../../docs/configuration.md#rabbitmq), [Redis](../../docs/configuration.md#redis), [leader election](../../docs/configuration.md#leader-election) and [locks](../../docs/configuration.md#locks). It also has these variables:

| Environment variable | Description | Required | Default |
|---|---|---|---|
| INVENTORY_RATE_LIMIT_BACKOFF | Milliseconds that a [rate limit group](../../docs/design.md#rate-limit-groups) waits after the first rate limit on inventories. The wait doubles each time until a bot in the group succeeds | No | 60 seconds |
| INVENTORY_RATE_LIMIT_MAX_BACKOFF | Maximum milliseconds that a group waits after a rate limit on inventories | No | 5 minutes |
| ESCROW_RATE_LIMIT_BACKOFF | Like `INVENTORY_RATE_LIMIT_BACKOFF`, but for escrow | No | 30 seconds |
| ESCROW_RATE_LIMIT_MAX_BACKOFF | Like `INVENTORY_RATE_LIMIT_MAX_BACKOFF`, but for escrow | No | 60 seconds |
| RATE_LIMIT_JITTER | How much longer than the group a job can wait, as a fraction of the wait from 0 to 1. The time is random for each job, so that the jobs do not all run at the same time | No | 0.2 |

If the backoff is higher than the maximum, the group waits for the maximum.

A job fails if it is older than its [`maxTime`](../../docs/design.md#queues) when the wait ends. The default is 10 minutes for inventories and 2 minutes for escrow, so if you increase the wait, also increase the `maxTime` of your jobs.

A bot that is rate limited also waits for the time that it reports itself. If you set a shorter wait, only the other bots in the group are used earlier.
