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
- Releases are built and published only by the `release.yml` workflow on GitHub-hosted runners, through
  [npm trusted publishing](https://docs.npmjs.com/trusted-publishers). The repo holds no npm token.
- The workflow can only stage a release (`npm stage publish`). A maintainer approves it on npm with two-factor
  authentication before it goes live.
- Every release carries a [provenance attestation](https://docs.npmjs.com/generating-provenance-statements) linking it
  to the commit and workflow run that built it. Verify it with `npm audit signatures`.
- The workflow's actions are pinned to commit SHAs, and its jobs get only the permissions they need.
