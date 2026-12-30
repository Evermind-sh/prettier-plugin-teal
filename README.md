# @evermind-sh/prettier-plugin-teal

A [Prettier](https://prettier.io) plugin that formats [Teal](https://github.com/teal-language/tl), the typed dialect
of Lua.

- **Parses with the Teal compiler's own parser.** The plugin runs tl's lexer and parser, so it accepts exactly the
  code `tl` accepts and never guesses at grammar.
- **Never loses code or comments.** Every comment is kept in source order, word for word. Formatting is idempotent,
  and the tests check that the syntax tree and tokens are unchanged by it.
- **No runtime dependencies.** The package ships tl 0.24.8 (MIT) inside it. Its only peer is Prettier 3.

```teal
-- before
local record Point x: number y: number end
local function len(p:Point):number return math.sqrt(p.x*p.x+p.y*p.y) end

-- after
local record Point
	x: number
	y: number
end
local function len(p: Point): number
	return math.sqrt(p.x * p.x + p.y * p.y)
end
```

## Requirements

- Node.js 20 or newer and Prettier 3.
- A Lua interpreter on your `PATH`: [LuaJIT](https://luajit.org) or Lua 5.1 to 5.4. The plugin tries `luajit`, then
  `lua`. Set [`tealLua`](#options) to use another.

| Platform      | Install Lua                   |
| ------------- | ----------------------------- |
| macOS         | `brew install luajit`         |
| Debian/Ubuntu | `sudo apt-get install luajit` |
| Fedora        | `sudo dnf install luajit`     |
| Windows       | `scoop install luajit`        |

## Install

```sh
npm install --save-dev prettier @evermind-sh/prettier-plugin-teal
# or
pnpm add --save-dev prettier @evermind-sh/prettier-plugin-teal
# or
yarn add --dev prettier @evermind-sh/prettier-plugin-teal
```

## Usage

Add the plugin to your [Prettier configuration](https://prettier.io/docs/configuration):

```json
{
  "plugins": ["@evermind-sh/prettier-plugin-teal"]
}
```

Then format as usual:

```sh
npx prettier --write "**/*.tl"
```

Teal files often use tabs. To format only `.tl` files with their own settings, put them in an override:

```json
{
  "overrides": [
    {
      "files": "*.tl",
      "options": {
        "plugins": ["@evermind-sh/prettier-plugin-teal"],
        "useTabs": true,
        "tabWidth": 4,
        "printWidth": 120
      }
    }
  ]
}
```

From code:

```js
import * as prettier from "prettier";

const formatted = await prettier.format(source, {
  filepath: "example.tl",
  plugins: ["@evermind-sh/prettier-plugin-teal"],
});
```

## Options

The plugin uses Prettier's `printWidth`, `tabWidth` and `useTabs`. It also adds:

| Option    | Default               | Description                                                                                             |
| --------- | --------------------- | ------------------------------------------------------------------------------------------------------- |
| `tealLua` | `luajit`, then `lua`  | The Lua interpreter that runs tl's parser: a command on `PATH` or a path to one.                        |
| `tealTl`  | the bundled tl 0.24.8 | A `tl.lua` to parse with instead, such as the one your project pins. Relative to the working directory. |

For example, to parse with the tl a LuaRocks tree installs:

```json
{
  "plugins": ["@evermind-sh/prettier-plugin-teal"],
  "tealTl": "lua_modules/share/lua/5.1/tl.lua"
}
```

## How it works

Prettier sends each file to a Lua process that loads `tl.lua` once and reuses it across files. Requests are
queued, so concurrent calls to `prettier.format` share the same process. Changing the interpreter or compiler
starts a fresh process. The worker exits after five seconds of inactivity or when the caller exits.
`parse.lua` returns the syntax tree, tokens and comments as JSON. Syntax errors include the filename, line and column.

tl's syntax tree drops some source detail, such as parameter names in function types and whether a type was written
`type X = record` or `record X`. The printer reads those back from the token list by position. Comments are attached
to the token after them and printed in source order, so none is dropped or moved past code. A comment longer than the
print width is reflowed onto several lines. At most one blank line is kept wherever the source had one or more.

## Ignoring code and formatting a selection

Put `-- prettier-ignore` on its own line before a statement, record field, table entry or call argument to
preserve its original spelling and spacing. The ignored code must still parse as Teal.

```lua
-- prettier-ignore
local coordinates = { 1,  2,  3 }
local count = #coordinates
```

Use Prettier's `--range-start` and `--range-end` (or the corresponding editor selection) to format the
complete statements touched by a range. Selecting part of a statement inside a function formats that statement
and keeps the surrounding function unchanged. Offsets are zero-based UTF-16 positions, with an exclusive end.

## Contributing

Bug reports, fixes and new formatting cases are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) to set up the repo
and run the tests. Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Security

Report vulnerabilities privately, as [SECURITY.md](SECURITY.md) describes. Every release is published from GitHub
Actions through npm trusted publishing, with a provenance attestation that links the package to the commit and
workflow that built it. Check it with `npm audit signatures`.

## Licence

[MIT](LICENSE). The bundled tl is MIT, copyright Hisham Muhammad
([vendor/tl.LICENSE](packages/prettier-plugin-teal/vendor/tl.LICENSE)).
