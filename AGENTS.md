# prettier-plugin-teal

<!-- evermind-home:start -->

## Evermind home repo

This repo is public. If you work on Evermind and can open its private home repo
(`~/WebstormProjects/evermind-home`), read that repo's `AGENTS.md` before starting. If you can't, skip
this section: everything needed to work here is in this file and `CONTRIBUTING.md`.

_Generated from Evermind's home repo; edits to this block are overwritten._

<!-- evermind-home:end -->

## This repo

`prettier-plugin-teal`, the Prettier plugin for Teal, published to npm as `@evermind-sh/prettier-plugin-teal`, an open
source package.

This repo is public and keeps no diary or time records: never commit claim records (prompt times, session bounds,
hours) here. _Evermind staff only, everyone else can skip this:_ the plugin was moved here from Sherman's
`tools/prettier-plugin-teal/`, whose `iterations/` and `sred/` hold its earlier history, and formatter work is
recorded in Sherman's diary, stream `teal-toolchain`, with paths relative to this repo.

- Nx + pnpm workspace with one publishable project, `packages/prettier-plugin-teal` (generated with `@nx/js:library`):
  `build` is `@nx/js:tsc` into `dist/packages/prettier-plugin-teal`, `test` is inferred by the `@nx/vitest` plugin,
  and `typecheck`, `verify-package` and `smoke` are in its `project.json`. `pnpm check` runs everything CI runs.
  Use Nx generators for new projects (`nx g … --no-interactive`).
- The specs need LuaJIT or Lua 5.1-5.4 on `PATH`; `TEAL_LUA=lua5.4 pnpm test` picks one.
- The published package has **no `dependencies`, `devDependencies` or `optionalDependencies`**: Prettier is its only
  peer, and `nx verify-package` fails if the built manifest has any. Tools go in the root `package.json`.
- `vendor/tl.lua` is upstream tl 0.24.8, unmodified. Never edit it; replace it whole to update tl (CONTRIBUTING.md).
- Keep the supply-chain settings in `pnpm-workspace.yaml` (`minimumReleaseAge`, `trustPolicy`, `blockExoticSubdeps`,
  `strictDepBuilds`). If an install trips one, ask before adding an exception.
- CI is Nx Cloud CI (`.nx/pipelines/ci.yaml`). `.github/workflows/release.yml` is the only GitHub Actions workflow, and
  it only releases: npm trusted publishing works from GitHub Actions, GitLab CI and CircleCI, not Nx Cloud CI. Don't
  add checks or other workflows to it.
- Pin every GitHub Action to a full commit SHA with its version in a comment.
- **Never publish to npm or run `nx release` locally.** Releases go only through `.github/workflows/release.yml`
  (docs/RELEASING.md); a maintainer approves each staged version with 2FA. Don't rename that workflow or its `npm`
  environment: npm's trusted publisher names them.
- Markdown files are named in SCREAMING_SNAKE_CASE (`RELEASING.md`, `CODE_OF_CONDUCT.md`), wherever they live.
- Pull request titles are Conventional Commits; they become the changelog. Don't edit `CHANGELOG.md` or the package
  version by hand.
