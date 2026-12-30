# Releasing

There is no release process yet. The repo has no GitHub Actions workflows, CI runs only on Nx Cloud CI
(`.nx/pipelines/ci.yaml`), and the repo holds no npm token. Nothing publishes to npm, and nobody should publish from a
laptop or run `nx release` locally.

## Why

The first release automation was a GitHub Actions workflow, `release.yml`, that ran Nx Release and then staged the
package on npm with [trusted publishing](https://docs.npmjs.com/trusted-publishers) and provenance. npm's trusted
publishing supports only GitHub Actions, GitLab CI and CircleCI, not Nx Cloud CI, so it went away with the workflow. The
last version of it, with its one-time npm and GitHub setup steps, is in git history: `git show 7b2fbe5:docs/releasing.md`
and `git show 7b2fbe5:.github/workflows/release.yml`.

## What is still here

`nx.json` keeps its `release` section (version from Conventional Commits, `v{version}` tags, a `CHANGELOG.md` written
from pull request titles) and the project keeps its `nx-release-publish` target. They are the starting point for
whatever comes next, and nothing runs them.

## Before the first release

A maintainer decides how to publish, for example by restoring a GitHub Actions release workflow only for releases or by
publishing another way, and updates this page, `SECURITY.md` and `AGENTS.md` to match.
