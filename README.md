# TF2 Automatic

An open-source platform to automate Team Fortress 2 trading. It is made up of separate applications that communicate using HTTP APIs and events. You can run many bots, and add your own applications.

## Highlights

- Control Steam accounts using an HTTP API
- Swagger documentation for all HTTP APIs
- Send and accept trade offers, and get an event when an offer changes
- Use more than one Steam account
- Receive events using RabbitMQ
- Add your own trading logic using the APIs and events

## How does it work?

You write your own application with the trading logic. It uses the APIs to tell the system what to do, for example to send a trade offer. It receives events when something happens, for example when an offer is accepted.

## Getting started

Read the [getting started](./docs/getting-started.md) guide. All documentation is in the [docs](./docs) folder.

## Questions

If you have questions or need help, use the [Discord server](https://discord.com/invite/dhd2EpbKyn).

## Contributing

Anyone can contribute to the project. See the [contributing guide](./CONTRIBUTING.md).
