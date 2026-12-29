# Welcome to the TF2 Automatic contributing guide

Thank you for showing interest in improving the project! This guide is made to help new contributors set up the project and propose changes.

## Getting started

This project is a monorepo and uses the [Nx](https://nx.dev/) monorepo tool to do a lot of cool things. If you are not familiar with Nx then please check out their [documentation](https://nx.dev/getting-started) and understand the [core concepts](https://nx.dev/core-features).

## Setting up project

It is recommended to use [Visual Studio Code](https://code.visualstudio.com/) and the [recommended extensions](./.vscode/extensions.json).

The project uses [pnpm](https://pnpm.io/) instead of npm. You need Node.js 26 and the pnpm version from the `packageManager` field in [package.json](./package.json). Install the dependencies using `pnpm install`.

Test if project is properly set up by attempting to build everything in the project using the following command: `node ./scripts/nx.js run-many -t build --all`. A graph of all applications and libraries can be seen using `node ./scripts/nx.js graph`.

## Running applications locally

Use the command `docker compose up -d` in the root of the repository to start the required services using Docker. Once done then you may for example use the command `node ./scripts/nx.js serve bot` to run the bot application or `node ./scripts/nx.js run-many -t serve -p bot,bot-manager` to run both the bot and bot manager.

Nx automatically loads environment variables from [different files](https://nx.dev/recipes/environment-variables/define-environment-variables). To configure an application, create a file called `.env.local` inside the application directory. Environment variable files are ignored using the .gitignore file, but please make sure you don't commit any secret values.

## Testing changes

### Unit tests and linting

Use `node ./scripts/nx.js test bot` to run the unit tests of a project, and `node ./scripts/nx.js lint bot` to lint it. Replace `bot` with the name of the project. To run one test file, add a pattern that matches its name: `node ./scripts/nx.js test bot --testPathPatterns=helpers.spec`.

Unit tests do not connect to real services. If the code uses Redis, use the mocks in [libs/testing](./libs/testing/src/mocks).

The pre-commit hook lints the projects that your changes affect. CI builds and tests the affected projects, but it does not lint them.

### End-to-end tests

The projects `queue-e2e` and `bptf-manager-e2e` test against a real Redis server. Use `node ./scripts/nx.js e2e queue-e2e` to run one of them. The tests need Docker, and they start and remove their own services. Before you run them, stop the services from `docker compose up -d`, because both use port 6379.

### Live tests

CI has no Steam credentials, so it never tests a real bot. If you change how an application behaves, run the application and test the full flow. For example, send the request to the API of the bot, look at the result on Steam, and make sure that the bot publishes the event.

If you fix a bug, reproduce it before you change the code. Then show that the bug happens without the fix and does not happen with it. If possible, add a unit test that fails without the fix.

In the pull request, describe what you tested live and what you could not test. Changes to documentation or CI do not need a live test.

## Things to know before changing code

- The `libs/*-data` libraries and `libs/tf2-format` are published to npm. A change to their exports can break projects that use them.
- Some dependencies are different from the versions on npm. The changes are in [patches](./patches) and [.pnpmfile.cjs](./.pnpmfile.cjs). Look there before you upgrade or debug a dependency.
- The `tf2-format` library is optimized for performance. If you change it, run the [benchmarks](./benchmarks/tf2-format) before and after the change.

## Building docker images

All applications use the same Dockerfile, and the application is built as part of building the image. For example, to build an image for the bot, use `docker build -t bot --build-arg APP=bot --build-arg VERSION="0.0.1" .` in the root of the repository. The `APP` build arg is the name of the application, and the optional `VERSION` build arg sets the version field in the package.json file.

## Contributing

Commits need to follow the [conventional commit format](https://www.conventionalcommits.org/en/v1.0.0/). Commit message linting has been set up to force you to follow the format. To ensure you follow the format, you can stage your changes and then use `pnpm run commit` to interactively create a commit message with the correct format.

Keep the commit message to one line and the pull request description short. Use the same format for the title of the pull request, because it becomes the commit message when the pull request is squashed. The commit type decides the version of the next release: `fix`, `perf` and `refactor` create a patch release, and `feat` creates a minor release. For a breaking change, also add a footer that starts with `BREAKING CHANGE:` to the commit message. Do not use `feat!:` or the `refactor` type for a breaking change, because the release tool does not create a major release for them.

The following steps should be used to make changes to the project and submit them on GitHub:

1. **Fork** the repository
2. **Clone** the fork to your computer
3. Create a **Branch** from the `main` branch
4. **Commit** changes to your branch (using `pnpm run commit`)
5. **Push** your work back to your fork
6. Submit a **Pull request** to the `main` branch

Note: Be sure to keep your own fork up to date with the upstream repository.
