# Contributing

Thanks for helping. This guide covers setting up the repo, making a change and getting it released.

## Before you start

- For a bug, [open an issue](https://github.com/Evermind-sh/prettier-plugin-teal/issues/new/choose) with the smallest
  `.tl` input that shows it, what the plugin printed and what you expected.
- For a new feature or a change to how something is laid out, open an issue first so the approach can be agreed on
  before you write code.
- Small fixes (typos, a missing test case) can go straight to a pull request.

## Set up

You need:

- Node.js 24 (`.node-version` names it; [fnm](https://github.com/Schniz/fnm) or nvm reads it).
- pnpm 12. `corepack enable` installs the version `package.json` names.
- LuaJIT or Lua 5.1 to 5.4 on your `PATH` (see the [README](README.md#requirements)).

```sh
git clone https://github.com/Evermind-sh/prettier-plugin-teal.git
cd prettier-plugin-teal
pnpm install
pnpm check
```

`pnpm install` will not install a version published less than a day ago or one published with weaker trust than
earlier versions, and no dependency may run install scripts (`pnpm-workspace.yaml`). If an install fails on one of
those checks, say so in your pull request rather than turning the check off.

## Layout

```
packages/prettier-plugin-teal/
  src/index.ts        the plugin: languages, options, parser (runs parse.lua) and printer
  src/worker.ts       reusable Lua process and request queue
  src/range.ts        selection of complete statements for range formatting
  src/parse.lua       runs tl's lexer and parser and prints the tree, tokens and comments as JSON
  src/printer.ts      the printer, a chain of classes, one per layer of the grammar:
    cursor.ts           tokens, positions and where each comment sits
    layout.ts           comments, blocks and bracketed lists, with their line breaks
    type-printer.ts     types and type declarations
    expression-printer.ts
    statement-printer.ts
  src/comment-text.ts reflowing long comments
  vendor/tl.lua       the bundled Teal compiler (tl 0.24.8), unmodified
  spec/               vitest specs and fixtures
tools/                checks on the built package (verify-package.ts, smoke.ts)
```

## Commands

| Command                                       | What it does                                                                |
| --------------------------------------------- | --------------------------------------------------------------------------- |
| `pnpm test`                                   | Runs the specs                                                              |
| `pnpm typecheck`                              | Type-checks the source and specs                                            |
| `pnpm build`                                  | Builds the package into `dist/packages/prettier-plugin-teal`                |
| `pnpm nx verify-package prettier-plugin-teal` | Builds, then checks the package has no dependencies and every runtime file  |
| `pnpm nx smoke prettier-plugin-teal`          | Builds, installs the packed package in a scratch project and formats a file |
| `pnpm check`                                  | Everything CI runs: type-check, tests, build and the format check           |
| `pnpm format`                                 | Formats the repo with Prettier                                              |

Set `TEAL_LUA` to run the specs under another interpreter, for example `TEAL_LUA=lua5.4 pnpm test`. CI runs them under
LuaJIT, Lua 5.1 and Lua 5.4.

## Writing tests

`packages/prettier-plugin-teal/spec/format.test.ts` has two kinds of test:

- **Cases**: an input and the exact output expected. Add one for every bug fixed and every layout rule changed.
- **Fixtures**: whole files in `spec/fixtures/`. Each is formatted and checked: formatting twice gives the same text,
  the syntax tree and tokens are unchanged, every comment word is kept in order, and no line runs past the print
  width unless nothing could break it. The formatted text is kept in `spec/__snapshots__/`; review its diff when it
  changes and update it with `pnpm test -u`.

## Pull requests

- Keep each pull request to one change, with tests.
- Run `pnpm check` before pushing. CI runs the same.
- Title the pull request as a [Conventional Commit](https://www.conventionalcommits.org): `fix: keep comments after
return`, `feat: support prettier-ignore`, `docs: ...`, `chore: ...`. Pull requests are squash-merged, so the title
  becomes the commit on `main`, and the release notes are built from those titles: `feat` is a minor release, `fix` a
  patch, and a `!` after the type (`feat!:`) or a `BREAKING CHANGE:` footer a major one.
- Don't edit `CHANGELOG.md` or the version in `package.json`; the release workflow writes both.
- Don't change `vendor/tl.lua` by hand. To update tl, replace the file with an upstream release, update the version
  in the README and the `tealTl` option's description, and note it in the pull request.

## Releasing

Maintainers release from GitHub Actions; see [docs/RELEASING.md](docs/RELEASING.md).

## Code of conduct

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).
