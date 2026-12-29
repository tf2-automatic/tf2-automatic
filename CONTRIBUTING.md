# Welcome to the TF2 Automatic contributing guide

Thank you for your interest in the project! This guide explains how to set up the project and propose changes.

## Getting started

All applications and libraries are in this one repository, and [Nx](https://nx.dev/) is used to build, test and run them. If you do not know Nx, read its [documentation](https://nx.dev/getting-started) and [core concepts](https://nx.dev/core-features).

The commands in this guide use `node ./scripts/nx.js`. This is a small wrapper for Nx that runs as many tasks at the same time as your computer has CPU cores. You can also use Nx directly, for example `pnpm nx serve <app>`.

## Set up the project

This is a normal TypeScript project, so you can use any editor, for example Neovim or Visual Studio Code. If you use Visual Studio Code, there is a list of [recommended extensions](./.vscode/extensions.json).

The project uses [pnpm](https://pnpm.io/) instead of npm. You can find the required versions of Node.js and pnpm in [package.json](./package.json). Fork and clone the repository, and then install the dependencies using `pnpm install`.

To test the setup, build everything using `node ./scripts/nx.js run-many -t build --all`. To see a graph of all applications and libraries, use `node ./scripts/nx.js graph`.

## Running applications locally

First, run `docker compose up -d` in the root of the repository to start the services that the applications need, for example RabbitMQ and Redis. Then use `node ./scripts/nx.js serve <app>` to run an application. Replace `<app>` with the name of the application, for example `bot`. To run more than one, use `node ./scripts/nx.js run-many -t serve -p <app>,<app>`.

To configure an application, create these files in the directory of the application. Nx loads the environment variables from them:

- `.env.local`: secrets, for example the password of the Steam account
- `.env`: everything else, for example the port

If a variable is in both files, Nx uses the value from `.env.local`. Git ignores both files, so they are not committed. See the [Nx documentation](https://nx.dev/recipes/environment-variables/define-environment-variables) for other files that Nx loads.

## Testing changes

### Unit tests and linting

Use `node ./scripts/nx.js test <project>` to run the unit tests of a project, and `node ./scripts/nx.js lint <project>` to lint it. Replace `<project>` with the name of an application or library, for example `bot` or `tf2-format`. To run one test file, add a pattern that matches its name, for example `node ./scripts/nx.js test <project> --testPathPatterns=helpers.spec`.

Unit tests do not connect to real services. If the code uses Redis, use the mocks in [libs/testing](./libs/testing/src/mocks).

The pre-commit hook lints the projects that your changes affect. CI builds and tests the affected projects.

### End-to-end tests

Some applications and libraries have end-to-end tests. These tests use Docker Compose to start real services, for example Redis, and remove them when the tests are done. CI runs them, and you can also run them locally using `node ./scripts/nx.js e2e <project>-e2e`. Before you run them, stop the services from `docker compose up -d`, because they can use the same ports.

### Changes to tf2-format

The output of the `tf2-format` library must be correct, and this is more important than speed. If you change the library:

1. Run the unit tests. If you fix a bug, add a test for that specific bug, with the item that caused it.
2. If you change a parser, run the [compare scripts](./benchmarks/tf2-format/README.md#compare-the-parsers). The same inventory can come from Steam Community, from TF2 using `node-tf2`, or from the TF2 API. The scripts make sure that the parsers give the same output for the same items.
3. Run the [benchmarks](./benchmarks/tf2-format) before and after the change, to make sure that the library did not become slower.

### Live tests

CI has no Steam credentials, so it never tests a real bot. If you change how an application behaves, run the application and test the full flow. For example, send the request to the API of the bot, look at the result on Steam, and make sure that the bot publishes the event.

If you fix a bug, reproduce it before you change the code. Then show that the bug happens without the fix and does not happen with it. If possible, add a unit test that fails without the fix.

In the pull request, describe what you tested live and what you could not test. If you change the GitHub Actions workflows, run them in your fork. See [releases in your fork](#releases-in-your-fork) for how to enable them. Changes to documentation do not need a live test.

## Things to know before changing code

- The `libs/*-data` libraries and `libs/tf2-format` are published to npm. A change to their exports can break projects that use them.
- Some dependencies are different from the versions on npm. The changes are in [patches](./patches) and [.pnpmfile.cjs](./.pnpmfile.cjs). Look there before you upgrade or debug a dependency.

## Releases

A push to the `main` branch starts the release workflow automatically. To release from the `dev` branch, start the workflow manually: open the Actions tab, select the Release workflow, click "Run workflow" and select the `dev` branch. This creates a prerelease, for example `v1.2.0-dev.1`.

The workflow only creates a release if there are commits that need one, for example a `feat` or `fix` commit. See [commit messages and releases](#commit-messages-and-releases). It creates a GitHub release and publishes Docker images of the changed applications.

### Releases in your fork

You can fork the project and add your own features. We also welcome pull requests for [features that most trading bots need](#which-features-to-contribute).

The release workflow also works in your fork:

1. Fork the repository.
2. Enable GitHub Actions in the Actions tab of your fork. GitHub disables them in new forks.
3. Push commits to your fork.

The Docker images are published to `ghcr.io/<your-username>`. The libraries are not published to npm from a fork, because the npm packages belong to this repository. That job fails, but the release and the Docker images still work. To use your version of a library, build it using `pnpm nx build <library>`, and then run `npm pack` in `dist/libs/<library>`. This creates a `.tgz` file that you can install in your project using `npm install <file>`.

## Building docker images

All applications use the same Dockerfile, and the application is built as part of building the image. To build an image, use `docker build -t <app> --build-arg APP=<app> --build-arg VERSION="0.0.1" .` in the root of the repository. Replace `<app>` with the name of the application, for example `bot`. The optional `VERSION` build arg sets the version field in the package.json file.

## Contributing

### Commit messages and releases

Commit messages must use the [conventional commit format](https://www.conventionalcommits.org/en/v1.0.0/). If the format is wrong, the commit fails. For help with the format, stage your changes and run `pnpm commit`. It asks questions and creates the message for you.

Keep the commit message to one line, except for a `BREAKING CHANGE:` footer, and keep the pull request description short. Use the same format for the title of the pull request, because it becomes the commit message when the pull request is squashed.

The commit message decides the version of the next release:

- Patch release: `fix`, `perf` or `refactor`
- Minor release: `feat`
- Major release: a `feat` or `fix` commit for a breaking change, with a footer that starts with `BREAKING CHANGE:` and describes what breaks

Other types, for example `docs` and `chore`, do not create a release. The short form `feat!:` is not supported yet, so use the footer.

### Which features to contribute

TF2 Automatic is a platform to build trading bots. Everyone who builds a trading bot must solve the same problems with Steam, backpack.tf and the libraries that connect to them. The platform solves these problems once, so that you can focus on your own trading bot.

Each application in the platform has one purpose. You build everything else in your own application, using the APIs and events.

We welcome pull requests for features that most trading bots need. Add features that are specific to your trading bot, for example trading logic or chat commands, to your own application.

For example, the [item-service](./apps/item-service) uses the APIs and events of the bots and the bot-manager, like a custom application does. It is part of the platform because everyone who trades TF2 items must parse items and store prices and stock limits.

### Create an issue first

Before you fix a bug or add a feature, we prefer that you create an [issue](https://github.com/tf2-automatic/tf2-automatic/issues/new/choose), or find the one that already exists. For a bug, describe what you expected, what happened, and the steps to reproduce it. For a feature, describe the problem that it solves. Then create a pull request that fixes the issue.

You do not need an issue for small changes, for example a typo in the documentation. If you have a question, ask it on the [Discord server](https://discord.com/invite/dhd2EpbKyn).

### Communication

These rules apply to everyone, and also to AI agents that write for you:

- Be respectful, concise and precise in issues, pull requests and comments.
- Describe one specific problem in each issue. If there is an error, include the full error message, the stack trace and the relevant logs. Remove passwords and tokens from them first.
- Keep each pull request focused on one change. If it becomes large, split it into smaller pull requests.
- Only write a comment if it adds something new, for example an answer or more details about a bug.

### Using AI agents

We welcome contributions that are made with AI agents, but we do not want to review AI slop. You are responsible for the changes that you submit, so make sure that they are [tested](#testing-changes). If an agent finds a bug, verify and reproduce it before you create an issue. You choose how your agent works and which tools it uses. The [AGENTS.md](./AGENTS.md) file only tells it where to find context, for example the documentation and the templates.

### Create a pull request

To make a change and submit it on GitHub:

1. **Fork** the repository
2. **Clone** the fork to your computer
3. Create a **Branch** from the `main` branch
4. **Commit** changes to your branch (using `pnpm commit`)
5. **Push** your work back to your fork
6. Submit a **Pull request** to the `main` branch. If it fixes an issue, write `Closes #<issue number>` in the description, so that the issue closes when the pull request is merged

Keep your fork up to date with this repository.
