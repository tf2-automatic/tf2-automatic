# Getting started

TF2 Automatic is a platform to build trading bots. It is not one finished trading bot. It is a collection of applications and libraries that you use to create your own trading bot, or a system with many bots.

The [bptf-manager](../apps/bptf-manager) and the [tf2-format](../libs/tf2-format) library also work by themselves, so you can use them without the rest of the system.

The applications are published as [Docker images](https://github.com/orgs/tf2-automatic/packages?repo_name=tf2-automatic). Some of the libraries are published to npm, and the others are only used inside this repository.

## Guides

Read the guides in this order:

1. [Architecture](architecture.md): the applications, and how they work together
2. [Setup](setup.md): how to run the applications
3. [Usage](usage.md): how to use the APIs and events
4. [Inventories and trades](features.md): how to load inventories and send trades
5. [Design](design.md): how the system handles events, lost data and retries in detail
