# Architecture

TF2 Automatic is made up of different applications with different responsibilities. At its core, there is the [bot](../apps/bot) and [bot-manager](../apps/bot-manager/).

The applications communicate with each other using HTTP APIs and events. The events are sent to a [RabbitMQ](https://www.rabbitmq.com/) message broker to ensure that anyone who wants the events will receive them. The events that the system generates can also be listened to by custom applications.

## Core applications and communications

In order to better understand the communication between applications, the following diagram has been made.

![Overview diagram](./diagrams/overview.svg)

The diagram shows the applications and the published libraries in this repository, and what they connect to. An arrow means that one part uses the other. The diagram is simplified, so the sections below describe the details. The [features](features.md) page shows step by step how inventories are loaded and how trades are sent.

### Custom applications

Custom applications can communicate with the bot and bot-manager, and receive events from RabbitMQ. The custom applications contains business logic to create custom trading logic that uses the APIs and events of the system and its different services.

### Bot manager

The bot manager is an optional part of the system, but it makes it possible to keep track of multiple bots, and it also provides different APIs to improve reliability and stability, such as fetching and caching inventories. The bot sends optional heartbeats to the bot manager. This allows the bot manager to keep track of active bots and provide this information to other applications.

### Bot

The bot acts as a Steam client and is controlled using a HTTP API. One bot runs one Steam account. The system is made for many bots, so run one bot for each account that you want to use. The bot also publishes events to RabbitMQ, such as friend requests, messages received, trades received, etc.

Under the hood, the bot uses all the "standard" NPM packages used to create a Steam bot, such as:

- [node-steam-user](https://github.com/DoctorMcKay/node-steam-user) to create a Steam client
- [node-steamcommunity](https://github.com/DoctorMcKay/node-steamcommunity) to send requests to Steam
- [node-steam-tradeoffer-manager](https://github.com/DoctorMcKay/node-steam-tradeoffer-manager) to automate trading
- [node-tf2](https://github.com/DoctorMcKay/node-tf2) to interact with the TF2 Game coordinator

Instead of having to write the same boilerplate code, you can use the bot and its APIs..

The bot also saves different files, such as [polldata](https://github.com/DoctorMcKay/node-steam-tradeoffer-manager/wiki/Polling#poll-data), item descriptions, and sentry files. It can be configured to save these files to either a local folder, or an [S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html) compatible bucket.

### Item service

The [item service](../apps/item-service) is an optional part of the system. It keeps the TF2 schema up to date, loads inventories and parses their items into a common format, and stores item prices. Other applications can get this data using its HTTP API, and it publishes events when the data changes.

The item service needs the bot manager. It uses the bot manager to find running bots and to load inventories. It gets the inventory of a bot directly from that bot, and it uses the Steam API key of a running bot to get the schema from Steam. The schema files are saved in an S3 compatible bucket.

### Backpack.tf manager

The [backpack.tf manager](../apps/bptf-manager) is an optional and standalone application that manages listings on [backpack.tf](https://backpack.tf/) for one or more accounts. Custom applications use its HTTP API to choose the listings that they want, and the manager creates, updates and deletes the listings on backpack.tf to match. It does not use the bot, the bot manager or RabbitMQ.

### Redis

[Redis](https://redis.io/) is used to cache and store data, to queue jobs, and for locks that prevent two processes from changing the same data at the same time.

### RabbitMQ

RabbitMQ is a message broker that allows for messages to be published and routed to different queues. Applications can consume the messages in the queue. Examples on how to use RabbitMQ can be found [here](https://www.rabbitmq.com/tutorials/tutorial-one-javascript.html).

## Libraries

The repository also contains [libraries](../libs). These are published to npm, so you can use them in a custom application:

- [bot-data](../libs/bot-data), [bot-manager-data](../libs/bot-manager-data), [bptf-manager-data](../libs/bptf-manager-data) and [item-service-data](../libs/item-service-data) contain the types and constants for the API of each application. If the application publishes events, the library contains those too.
- [common-data](../libs/common-data) contains types that the other data libraries share.
- [tf2-format](../libs/tf2-format) converts TF2 items between different formats.

The other libraries contain code that the applications share, such as configuration, events, storage and job queues.

## Continue reading

Continue reading about the design [here](design.md).
