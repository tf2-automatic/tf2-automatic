# TF2 Automatic

## Read before you start

| Task | Read |
|---|---|
| Change anything | [CONTRIBUTING.md](./CONTRIBUTING.md) |
| Add a feature | [Architecture](./docs/architecture.md) |
| Change events, jobs, locks or caching | [Design](./docs/design.md) |
| Add or change an event | [Events](./docs/events.md), and update the page |
| Add or change an environment variable | [Configuration](./docs/configuration.md) and the README of the application, and update them |

## Easy to miss

- Run Nx using `node ./scripts/nx.js`, for example `node ./scripts/nx.js test tf2-format`. If a task succeeds, Nx can hide its output. To see it, add `--output-style=static`.
- To run one test file, use `node ./scripts/nx.js test tf2-format --testPathPatterns=helpers.spec`. If no file matches the pattern, the command still succeeds, so make sure that the tests ran.
- The `libs/*-data` libraries and `libs/tf2-format` are published to npm. A change to their exports can break other projects.
- Some dependencies are different from the versions on npm. Look in [patches](./patches) and [.pnpmfile.cjs](./.pnpmfile.cjs) before you upgrade or debug a dependency.

## Issues and pull requests

`gh issue create` skips the issue forms. Use the matching form in [.github/ISSUE_TEMPLATE](./.github/ISSUE_TEMPLATE): write each `label` as a heading, and set the issue type from `type`, for example `--type Bug`.

For the description of a pull request, use the [pull request template](./.github/pull_request_template.md).
