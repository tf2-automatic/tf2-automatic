# TF2 Automatic

TF2 Automatic is a platform to build trading bots for Team Fortress 2. This file tells you where to find the documentation and templates that you need.

## Read before you start

| Task | Read |
|---|---|
| Change anything | [CONTRIBUTING.md](./CONTRIBUTING.md) |
| Add a feature | [Architecture](./docs/architecture.md) |
| Change events, jobs, locks or caching | [Design](./docs/design.md) |
| Change how inventories or trades work | [Inventories and trades](./docs/features.md), and update the page |
| Add or change an event | [Events](./docs/events.md), and update the page |
| Add or change an environment variable | [Configuration](./docs/configuration.md) and the README of the application, and update them |

## Plans

If you want to write a plan file, you can put it in `./plans`. Git ignores this directory.

## Running tests

- If a task succeeds, Nx can hide its output. To see it, add `--output-style=static`.
- If no file matches `--testPathPatterns`, the command can still succeed, so make sure that the tests ran.

## Issues and pull requests

Keep issues, pull requests and comments specific and short. Before you write one, read [Communication](./CONTRIBUTING.md#communication).

GitHub only shows the issue forms on its website. If you create an issue in another way, use the matching form in [.github/ISSUE_TEMPLATE](./.github/ISSUE_TEMPLATE). Write the name of each field as a heading, for example "Steps to reproduce". If you have push access, set the issue type to the `type` of the form.

For the description of a pull request, use the [pull request template](./.github/pull_request_template.md).
