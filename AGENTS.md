# TF2 Automatic

This file tells you where to find the documentation and templates that you need.

## Documentation

Start with the [README](./README.md) and the [contributing guide](./CONTRIBUTING.md). The rest of the documentation is in [docs](./docs), and the applications and libraries have their own README.

If your change makes the documentation wrong or incomplete, update it in the same pull request.

## Plans

If you want to write a plan file, you can put it in `./plans`. Git ignores this directory.

## Running tests

- If a task succeeds, Nx can hide its output. To see it, add `--output-style=static`.
- If no file matches `--testPathPatterns`, the command can still succeed, so make sure that the tests ran.

## Issues and pull requests

Before you write an issue, a pull request or a comment, read these:

- [Communication](./CONTRIBUTING.md#communication): how to write issues, pull requests and comments.
- [Contributing](./CONTRIBUTING.md#contributing): what we expect from issues and pull requests.
- [Issue templates](./.github/ISSUE_TEMPLATE): use the one that matches your issue. Write the name of each field as a heading, for example "Steps to reproduce". If you have push access, set the issue type to the `type` of the template.
- [Pull request template](./.github/pull_request_template.md): use it for the description of the pull request.

If you do not use the GitHub website, the templates are usually not filled in for you, so use them yourself.

Before you create an issue for a bug, investigate the cause and reproduce the bug. Include the proof in the issue, for example the steps, the output or a failing test. If you cannot reproduce it, do not create the issue.
