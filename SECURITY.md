# Security policy

## Supported versions

Only the latest release receives fixes.

## Reporting a vulnerability

Report it privately through
[GitHub's private vulnerability reporting](https://github.com/Evermind-sh/prettier-plugin-teal/security/advisories/new).
Don't open a public issue. Include the version, how to reproduce it and what it lets an attacker do. You will get a
reply within a week, and a fix or a plan once the report is confirmed.

## How releases are protected

- The package has no runtime dependencies. tl, the Teal compiler it runs, is vendored unmodified.
- The repo holds no npm token, and nothing in it publishes to npm. Releases are cut by a maintainer and are not
  automated yet (see [docs/releasing.md](docs/releasing.md)).
- Installs in this repo refuse versions published less than a day ago or with weaker trust than earlier ones
  (`pnpm-workspace.yaml`).
