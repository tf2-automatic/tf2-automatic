# item-service

The item-service loads the TF2 schema, converts inventories to a common format, and stores item prices.

## Features

- Get the TF2 schema from Steam, and update it when TF2 has a new version.
- Look up items, qualities, effects, paints and more in the schema.
- Load inventories using the bot-manager and the bots, and convert the items to a common format.
- Store prices for a type of item or for one specific item.

## API

To see the Swagger documentation of the HTTP API, run the application and open `/docs` on its port.

## Prerequisites

The item-service needs:

- A Redis server. It can be standalone or use sentinel, and must use the `noeviction` memory policy.
- A RabbitMQ server.
- An S3 compatible bucket.
- The [bot-manager](../bot-manager) with at least one running bot. To get the schema from Steam, at least one running bot must have a `STEAM_API_KEY`.

## Configuration

You configure the item-service using environment variables. It uses the shared variables for [general](../../docs/configuration.md#general), [RabbitMQ](../../docs/configuration.md#rabbitmq), [Redis](../../docs/configuration.md#redis), [storage](../../docs/configuration.md#storage), [leader election](../../docs/configuration.md#leader-election) and [locks](../../docs/configuration.md#locks). It also has these variables:

| Environment variable | Description | Required | Default |
|---|---|---|---|
| BOT_MANAGER_URL | URL of the bot-manager | Yes |  |
| SCHEMA_UPDATE_TIMEOUT | Minimum milliseconds between checks for a new schema. A forced update ignores it | No | 5 minutes |
| SCHEMA_LIMITER_DURATION | Minimum milliseconds between requests that fetch the schema | No | 1000 |
