# TF2 Automatic

This file tells you where to find the documentation and templates that you need.

## Documentation

- [CONTRIBUTING.md](./CONTRIBUTING.md): how to run, test and submit changes. Read it before you change anything.
- [Architecture](./docs/architecture.md): the applications of the platform and how they work together.
- [Design](./docs/design.md): the design principles, for example queues, locks and idempotency.
- [Features](./docs/features.md): how the main features work, step by step.
- [Events](./docs/events.md): all events and their data.
- [Configuration](./docs/configuration.md): the environment variables that the applications share.
- The README of each application and library: what it does and how to use it.

Read the documentation for the part that you change. If your change makes it wrong or incomplete, update it in the same pull request.

## Plans

If you want to write a plan file, you can put it in `./plans`. Git ignores this directory.

## Running tests

- If a task succeeds, Nx can hide its output. To see it, add `--output-style=static`.
- If no file matches `--testPathPatterns`, the command can still succeed, so make sure that the tests ran.

## Issues and pull requests

Before you write an issue, a pull request or a comment, read these:

- [Contributing](./CONTRIBUTING.md#contributing): what we expect from issues and pull requests, and how to communicate.
- [Issue templates](./.github/ISSUE_TEMPLATE): use the one that matches your issue. Write the name of each field as a heading, for example "Steps to reproduce". If you have push access, set the issue type to the `type` of the template.
- [Pull request template](./.github/pull_request_template.md): use it for the description of the pull request.

GitHub only fills in the templates on its website, so use them yourself if you create an issue or pull request in another way.
