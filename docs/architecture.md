# Architecture

TF2 Automatic is made up of separate applications. They are made to be used together. The main ones are the [bot](../apps/bot), the [bot-manager](../apps/bot-manager/) and the [item-service](../apps/item-service). The [bptf-manager](../apps/bptf-manager) is different, because you can also use it without the rest of the system.

The applications communicate using HTTP APIs and events. They send the events to [RabbitMQ](https://www.rabbitmq.com/), and any application can receive them from there, including your own.

Every application has Swagger documentation for its HTTP API. To see it, run the application and open `/docs`. See the [usage](usage.md#apis) page.

## Overview

![Overview diagram](./diagrams/overview.svg)

TF2 Automatic does all communication with Steam and backpack.tf, so that your custom application does not have to. It handles the parts that every trading bot needs, for example logging in to Steam, trying again when a request fails, keeping track of offers and staying within the rate limits of backpack.tf. You do not need to write this code again for each bot, so you can focus on your trading logic.

The diagram shows the applications and the main libraries in this repository, and what they connect to. An arrow means that one part uses the other. The diagram is simplified, so the sections below describe the details. The [inventories and trades](features.md) page shows step by step how inventories are loaded and how trades are sent.

## Dos and don'ts

### Do

- Put your trading logic, and everything else that is specific to you, in your own application.
- Use the APIs to do something, and use the events to know when something happened.
- Make sure that your application still works correctly if it receives the same event twice, or if data is lost. See the [design](design.md) page.
- [Create an issue](../CONTRIBUTING.md#create-an-issue-first) if something is missing in the APIs or events.

### Don't

- Don't call Steam or backpack.tf from your own application. If you need to, you are most likely doing something wrong, or an API is missing. The applications can't handle retries and rate limits for requests that they do not know about.
- Don't add your own trading logic or integrations to the applications. Your version becomes different from this repository, and each update becomes more difficult. See [what belongs in this project](../CONTRIBUTING.md#what-belongs-in-this-project).
- Don't use TF2 Automatic as the only place where you store prices and desired listings. Keep your own copy.

## Applications

### Custom applications

A custom application is an application that you write. It contains your trading logic, for example which offers to accept. It uses the HTTP APIs of the other applications, and receives their events from RabbitMQ. You can write it in any programming language.

### Bot manager

The bot-manager keeps track of all bots, tries again when a trade or an inventory request fails, and caches inventories.

Each bot sends heartbeats to the bot-manager. A heartbeat is a regular message that says that the bot is running and what its address is. The bot-manager uses the heartbeats to know which bots are running, and other applications can get this list from it.

### Bot

The bot is a Steam client that you control using an HTTP API. One bot runs one Steam account, so run one bot for each account that you want to use. The bot also publishes events to RabbitMQ, for example when it receives a friend request, a message or a trade offer.

The bot uses these npm packages:

- [node-steam-user](https://github.com/DoctorMcKay/node-steam-user) to create a Steam client
- [node-steamcommunity](https://github.com/DoctorMcKay/node-steamcommunity) to send requests to Steam
- [node-steam-tradeoffer-manager](https://github.com/DoctorMcKay/node-steam-tradeoffer-manager) to automate trading
- [node-tf2](https://github.com/DoctorMcKay/node-tf2) to communicate with TF2

The bot saves files, for example login tokens, item descriptions and [poll data](https://github.com/DoctorMcKay/node-steam-tradeoffer-manager/wiki/Polling#poll-data), which is the last known state of its trade offers. You choose if it saves them to a local folder or to an [S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html) compatible bucket.

### Item service

The [item-service](../apps/item-service) gives you the information about TF2 items that you need to trade them. It keeps the TF2 schema up to date, loads inventories and parses their items into a common format, and stores item prices. The TF2 schema is the list of all items, qualities, effects and more that exist in TF2. Other applications can get this data using the HTTP API of the item-service, and it publishes events when the data changes.

The item-service needs the bot-manager and at least one running bot, because it uses them to load inventories and to get the schema from Steam. It saves the schema files in an S3 compatible bucket.

### Backpack.tf manager

The [bptf-manager](../apps/bptf-manager) manages listings on [backpack.tf](https://backpack.tf/) for one or more accounts. You use its HTTP API to choose the listings that you want, and it creates, updates and deletes listings on backpack.tf to match. It does not use the other applications or RabbitMQ, so you can also use it with a trading bot that is not built with TF2 Automatic.

## Infrastructure

### Redis

[Redis](https://redis.io/) is used to cache and store data, to queue jobs, and for locks that prevent two processes from changing the same data at the same time.

### RabbitMQ

RabbitMQ receives the events from the applications and puts them in queues. To receive events, an application creates a queue and reads the messages from it. See the [RabbitMQ tutorial](https://www.rabbitmq.com/tutorials/tutorial-one-javascript.html).

## Libraries

The repository also contains [libraries](../libs) that you can use if you write your custom application in TypeScript or JavaScript:

- The `*-data` libraries, for example [bot-data](../libs/bot-data), contain the types, URLs and event names for the applications.
- [tf2-format](../libs/tf2-format) is a fast library to parse TF2 items and convert them between different formats. We recommend it for all TF2 trading projects. It works by itself, so you can also use it without the applications.

The other libraries are only used inside this repository.

## Continue reading

Continue with the [setup](setup.md).
