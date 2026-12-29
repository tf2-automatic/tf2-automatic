# Getting started

TF2 Automatic is a platform to build trading bots. It is a collection of applications and libraries that you use to create your own trading bot, or a system with many bots.

Most of the applications are designed to be used together. The [bptf-manager](../apps/bptf-manager) and the [tf2-format](../libs/tf2-format) library are exceptions. They are designed to work independently of TF2 Automatic, so that it is easier to use them in other projects.

The applications are published as [Docker images](https://github.com/orgs/tf2-automatic/packages?repo_name=tf2-automatic). Some of the libraries are published to npm, and the others are only used inside this repository.

## Guides

Read the guides in this order:

1. [Architecture](architecture.md): the applications, and how they work together
2. [Setup](setup.md): how to run the applications
3. [Usage](usage.md): how to use the APIs and events
4. [Inventories and trades](features.md): how to load inventories and send trades
5. [Design](design.md): the design patterns that the system uses
