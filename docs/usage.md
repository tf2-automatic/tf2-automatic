# Usage

This page explains how to use the APIs, events and types after you [set up](setup.md) the system.

## APIs

Every application has [Swagger](https://swagger.io/) documentation for its HTTP API. To see it, run the application and open `/docs` on its port. The page lists all requests of that application, and you can also send requests from it.

If you use the sample from the [setup](setup.md), these are the addresses:

- bot: `http://localhost:3000/docs`
- bot-manager: `http://localhost:3001/docs`
- item-service: `http://localhost:3003/docs`

## Events

See the [list of events](./events.md). To receive events, create a durable queue in RabbitMQ, bind it to the exchange of the application, and read the messages from the queue.

The [RabbitMQ example](../examples/rabbitmq/) shows how to do this.

## Types

If you use TypeScript, you can use the types and constants from the `*-data` libraries, for example `bot-data` and `bot-manager-data`.

The [bot-data example](../examples/bot-data-usage) shows how to get an inventory from a bot using the `bot-data` library.

## Continue reading

Continue with [inventories and trades](features.md).
