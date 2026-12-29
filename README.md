# TF2 Automatic

An open-source platform to build Team Fortress 2 trading bots. It does all communication with Steam and backpack.tf, so that you only write your own trading logic.

## Highlights

- Control Steam accounts using an HTTP API
- Swagger documentation for all HTTP APIs
- Send and accept trade offers, and get an event when an offer changes
- Use more than one Steam account
- Receive events using RabbitMQ

## How does it work?

You write your own application with the trading logic. It uses the APIs to tell the system what to do, for example to send a trade offer. It receives events when something happens, for example when an offer is accepted.

## Getting started

Read the [getting started](./docs/getting-started.md) guide. All documentation is in the [docs](./docs) folder.

## Questions

If you have questions or need help, use the [Discord server](https://discord.com/invite/dhd2EpbKyn).

## Contributing

Anyone can contribute to the project. See the [contributing guide](./CONTRIBUTING.md).
