# bot-manager

The bot-manager keeps track of many bots, and uses them to send trades and load inventories. Other applications can use it to find the address of each bot.

## Features

- Keep track of which bots are running and where to find them.
- Queue jobs to create, accept, confirm, counter, delete and refresh offers. If the bot is offline, the job waits for a limited time.
- Load inventories using any running bot, and cache them. Cached inventories are updated when items are traded.
- Get how many days Steam holds a trade with an account, and cache the result.
- Show which items an account gains and loses if its active offers are accepted.

## API

To see the Swagger documentation of the HTTP API, run the application and open `/docs`, for example `http://localhost:3000/docs`.

## Prerequisites

The bot-manager needs a RabbitMQ server and a Redis server. The Redis server can be standalone or use sentinel, and must use the `noeviction` memory policy.

## Configuration

You configure the bot-manager using environment variables. It uses the shared variables for [general](../../docs/configuration.md#general), [RabbitMQ](../../docs/configuration.md#rabbitmq), [Redis](../../docs/configuration.md#redis), [leader election](../../docs/configuration.md#leader-election) and [locks](../../docs/configuration.md#locks).
