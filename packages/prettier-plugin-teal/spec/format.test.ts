// Specs for the Teal Prettier plugin: every fixture formats idempotently to the same AST, tokens and comment words, plus
// focused cases for comments, blank lines and layout. Run with `pnpm test`; set TEAL_LUA to test another interpreter.
import { strict as assert } from "node:assert";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, globSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as prettier from "prettier";
import { describe, expect, test } from "vitest";
import { filledWords } from "../src/comment-text.ts";
import { parseTeal } from "../src/index.ts";
import type { ParseResult } from "../src/index.ts";

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, "fixtures");
const plugin = join(here, "..", "src", "index.ts");
const lua = process.env["TEAL_LUA"] || undefined;

const format = (text: string, filepath = "spec.tl"): Promise<string> =>
  prettier.format(text, {
    filepath,
    parser: "teal",
    plugins: [plugin],
    useTabs: true,
    tabWidth: 4,
    printWidth: 120,
    ...(lua ? { tealLua: lua } : {}),
  });

const parse = (text: string, file: string): ParseResult => parseTeal(text, file, { lua });

// The AST without positions and comments, which formatting may move.
const POSITIONS = new Set(["x", "y", "xend", "yend", "comments"]);
const strip = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(strip);
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      if (!POSITIONS.has(k)) o[k] = strip(x);
    return o;
  }
  return v;
};

const files = globSync("**/*.tl", { cwd: fixtures }).sort();

describe("fixtures", () => {
  test("there are some", () => assert.ok(files.length > 0));
  for (const file of files) {
    const text = readFileSync(join(fixtures, file), "utf8");
    test(file, async () => {
      const once = await format(text, file);
      assert.equal(await format(once, file), once, "formatting is idempotent");
      const before = parse(text, file);
      const after = parse(once, file);
      assert.deepEqual(strip(after.ast), strip(before.ast), "the AST is unchanged");
      // tl's AST drops function-type parameter names and type parentheses, so compare the tokens too
      // (commas and semicolons aside, which layout may add or remove)
      const toks = (p: ParseResult) => p.tokens.map((t) => t.tk).filter((tk) => tk !== "," && tk !== ";");
      assert.deepEqual(toks(after), toks(before), "the tokens are unchanged");
      // A comment longer than the print width is reflowed (comment-text.ts, filledComment) into several comment lines, so the
      // invariant is that no word is lost or reordered — not that the line breaks or the `--` markers stay put. The
      // marker is stripped from each line before comparing for exactly that reason.
      const words = (p: ParseResult) =>
        p.comments
          .map((c) => c.text.trimEnd())
          .map((t) => t.replace(/^--!?\s?/, ""))
          .join(" ")
          .split(/\s+/)
          .filter((w) => w !== "");
      assert.deepEqual(words(after), words(before), "comments are kept in order, word for word");
      // A line may run long only where nothing can break it: one word, a string literal whose line would fit without its
      // contents, or a line the formatter reproduces unchanged — the one honest sign that it has no break point to offer.
      const fits = (line: string): boolean => line.replace(/\t/g, "    ").length <= 120;
      // A long string (`[[…]]`) is one such token by design: the SQL inside it is laid out by hand. Blank the literal,
      // keeping its newlines so line numbers still line up, and measure what is left around it.
      const blank = (text: string): string =>
        text.replace(/\[(=*)\[[\s\S]*?\]\1\]/g, (m) => "[[long]]" + "\n".repeat(m.split("\n").length - 1));
      // A line formatting left alone: comparing the two blanked texts, equality at the same index means the plugin found
      // nothing in that line to lay out. The length guard keeps the comparison honest when formatting moved a line's number.
      const srcLines = blank(text).split("\n");
      const outLines = blank(once).split("\n");
      for (const [i, line] of outLines.entries())
        assert.ok(
          fits(line) ||
            !/\s/.test(line.trim()) ||
            (srcLines.length === outLines.length && srcLines[i] === line) ||
            fits(line.replace(/"(?:[^"\\]|\\.)*"/g, '""')),
          `long line: ${line}`,
        );
      await expect(once).toMatchFileSnapshot(join(here, "__snapshots__", `${file}.formatted`));
    });
  }
});

// [name, input, expected output]
const cases: Record<string, [name: string, input: string, expected: string][]> = {
  comments: [
    ["trailing on a statement", "local x = 1   -- one\nlocal y = 2\n", "local x = 1 -- one\nlocal y = 2\n"],
    [
      "a paragraph with a word too long for any line stays wrapped, the word on a line of its own",
      "-- one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen\n-- see https://example.com/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa for more\nlocal x = 1\n",
      "-- one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen\n-- see\n-- https://example.com/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n-- for more\nlocal x = 1\n",
    ],
    ["own line before a statement", "local x = 1\n-- about y\nlocal y = 2\n", "local x = 1\n-- about y\nlocal y = 2\n"],
    [
      "trailing the opening brace",
      "local t = { -- after brace\n  a = 1, -- a\n  b = 2\n}\n",
      "local t = { -- after brace\n\ta = 1, -- a\n\tb = 2,\n}\n",
    ],
    [
      "dangling before the closing brace",
      "local t = {\n  a = 1,\n  -- end\n}\n",
      "local t = {\n\ta = 1,\n\t-- end\n}\n",
    ],
    ["alone in an empty table", "local t = {\n  -- nothing yet\n}\n", "local t = {\n\t-- nothing yet\n}\n"],
    ["trailing the brace of an empty table", "local t = { -- nothing\n}\n", "local t = { -- nothing\n}\n"],
    ["trailing a call argument", "f(a, -- first\n  b)\n", "f(\n\ta, -- first\n\tb\n)\n"],
    ["in an empty block", "if x then\n  -- nothing\nend\n", "if x then\n\t-- nothing\nend\n"],
    [
      "trailing then and else",
      "if x then -- yes\n  a()\nelse -- no\n  b()\nend\n",
      "if x then -- yes\n\ta()\nelse -- no\n\tb()\nend\n",
    ],
    [
      "before end goes last in the block",
      "function f()\n  a()\n  -- last\nend\n",
      "function f()\n\ta()\n\t-- last\nend\n",
    ],
    [
      "long comments verbatim",
      "--[[ keep\n   this   spacing ]]\nlocal x = 1\n",
      "--[[ keep\n   this   spacing ]]\nlocal x = 1\n",
    ],
    ["at the end of the file", "local x = 1\n\n-- the end\n", "local x = 1\n\n-- the end\n"],
    [
      "record fields",
      "local record R\n  a: integer -- count\n  -- the name\n  b: string\nend\n",
      "local record R\n\ta: integer -- count\n\t-- the name\n\tb: string\nend\n",
    ],
  ],
  "blank lines": [
    ["several become one", "local x = 1\n\n\n\nlocal y = 2\n", "local x = 1\n\nlocal y = 2\n"],
    ["none stay none", "local x = 1\nlocal y = 2\n", "local x = 1\nlocal y = 2\n"],
    ["dropped at block edges", "function f()\n\n  a()\n\nend\n", "function f()\n\ta()\nend\n"],
    ["before a comment", "local x = 1\n\n-- y\nlocal y = 2\n", "local x = 1\n\n-- y\nlocal y = 2\n"],
    ["between a comment and its item", "local x = 1\n-- y\n\nlocal y = 2\n", "local x = 1\n-- y\n\nlocal y = 2\n"],
    ["between table items", "local t = {\n  a = 1,\n\n\n  b = 2,\n}\n", "local t = {\n\ta = 1,\n\n\tb = 2,\n}\n"],
    ["leading blank lines in the file", "\n\nlocal x = 1\n", "local x = 1\n"],
  ],
  layout: [
    ["table spacing", "local t = {a=1,b={1,2}}\n", "local t = { a = 1, b = { 1, 2 } }\n"],
    ["quotes as written", "local a, b = 'x', \"y\"\n", "local a, b = 'x', \"y\"\n"],
    ["empty table and call", "local t = { }\nf( )\n", "local t = {}\nf()\n"],
    ["union and map types", "local x: string|{string:any}\n", "local x: string | {string: any}\n"],
    ["empty function inline", "f(function()\nend)\n", "f(function() end)\n"],
    ["empty record keeps its end line", "local record R end\n", "local record R\nend\n"],
    [
      "long call breaks one argument per line",
      `f(${"aaaaaaaaaa, ".repeat(10)}b)\n`,
      `f(\n${"\taaaaaaaaaa,\n".repeat(10)}\tb\n)\n`,
    ],
    [
      "long table breaks with a trailing comma",
      `local t = { ${"aaaaaaaaaa, ".repeat(10)}b }\n`,
      `local t = {\n${"\taaaaaaaaaa,\n".repeat(10)}\tb,\n}\n`,
    ],
    ["multi-line source table stays broken", "local t = {\n  a = 1 }\n", "local t = {\n\ta = 1,\n}\n"],
    [
      "function body argument",
      "describe('x', function()\n  it('y', function() assert(true) end)\nend)\n",
      "describe('x', function()\n\tit('y', function()\n\t\tassert(true)\n\tend)\nend)\n",
    ],
    [
      "parenthesised function-typed parameters keep their parentheses",
      "local function f(say: (function(): string), n?: number) end\nlocal type F = function(say: (function(): string), n: number)\n",
      "local function f(say: (function(): string), n?: number) end\nlocal type F = function(say: (function(): string), n: number)\n",
    ],
    [
      "function after or keeps its body one level in",
      "local now = o.now or function(): number\n\treturn 1\nend\n",
      "local now = o.now or function(): number\n\treturn 1\nend\n",
    ],
    [
      "generic record field keeps a function-typed parameter's name",
      "local record C\n\tpoll: function<V>(self: C, read: (function(): V), timeout?: number): V\nend\n",
      "local record C\n\tpoll: function<V>(self: C, read: (function(): V), timeout?: number): V\nend\n",
    ],
    [
      "generic record method type keeps names",
      "local record E<T>\n\tto_satisfy: function(self: E<T>, check: (function(T): boolean), description?: string)\nend\n",
      "local record E<T>\n\tto_satisfy: function(self: E<T>, check: (function(T): boolean), description?: string)\nend\n",
    ],
    [
      "generic function expression keeps parentheses",
      "local t: any = {}\nt.poll = function<V>(_: any, read: (function(): V), timeout?: number): V\n\treturn read()\nend\n",
      "local t: any = {}\nt.poll = function<V>(_: any, read: (function(): V), timeout?: number): V\n\treturn read()\nend\n",
    ],
    [
      "method of a generic record keeps parentheses",
      "local record E<T>\n\tx: T\nend\nfunction E:to_satisfy(check: (function(T): boolean), description?: string) end\n",
      "local record E<T>\n\tx: T\nend\nfunction E:to_satisfy(check: (function(T): boolean), description?: string) end\n",
    ],
    [
      "function in the middle of an and/or chain",
      "local x = a and function()\n\treturn 1\nend or nil\n",
      "local x = a and function()\n\treturn 1\nend or nil\n",
    ],
    ["trailing table after or", "local t = opts or {\n\ta = 1,\n}\n", "local t = opts or {\n\ta = 1,\n}\n"],
    [
      "a long return list breaks its last call, inside a function argument too",
      'local function f()\n\tif a then\n\t\tif b then\n\t\t\tm(function(actual: any): boolean, string\n\t\t\t\treturn contains(actual, item), ("expected %s to contain %s"):format(expect.show(actual), expect.show(item))\n\t\t\tend)\n\t\tend\n\tend\nend\n',
      'local function f()\n\tif a then\n\t\tif b then\n\t\t\tm(function(actual: any): boolean, string\n\t\t\t\treturn contains(actual, item), ("expected %s to contain %s"):format(\n\t\t\t\t\texpect.show(actual),\n\t\t\t\t\texpect.show(item)\n\t\t\t\t)\n\t\t\tend)\n\t\tend\n\tend\nend\n',
    ],
    ["operators", "local x = - -2 + not not y .. #t\n", "local x = - -2 + not not y .. #t\n"],
    [
      "generic function and casts",
      "local function id<T>(x:T):T return x as T end\n",
      "local function id<T>(x: T): T\n\treturn x as T\nend\n",
    ],
  ],
};

for (const [group, list] of Object.entries(cases)) {
  describe(group, () => {
    for (const [name, input, expected] of list) {
      test(name, async () => {
        const out = await format(input);
        assert.equal(out, expected);
        assert.equal(await format(out), out, "idempotent");
      });
    }
  });
}

test("a syntax error names the file, line and column", async () => {
  await assert.rejects(format("local x = = 1\n", "bad.tl"), /bad\.tl:1:\d+:/);
});

test("a large file reaches the parser whole, its last line included", () => {
  // 3000 declarations, ~75 KB: the text goes through a temporary file, and none of it may be lost on the way
  const lines = Array.from({ length: 3000 }, (_, i) => `local value_${i} = ${i}\n`);
  const text = lines.join("");
  assert.ok(text.length > 65536);
  const parsed = parse(text, "big.tl");
  const last = parsed.tokens.filter((t) => t.tk === "value_2999");
  assert.equal(last.length, 1);
  assert.equal(last[0]?.y, 3000);
});

test("a comment with no room for its words is still a comment", () => {
  const out = prettier.doc.printer.printDocToString(filledWords(["some", "words"], 40, 120), {
    printWidth: 120,
    tabWidth: 4,
    useTabs: true,
  }).formatted;
  assert.equal(out, "-- some words");
});

test("a missing interpreter names what to install", () => {
  assert.throws(() => parseTeal("local x = 1\n", "x.tl", { lua: "no-such-lua-here" }), /no Lua interpreter found/);
});

test("tealTl parses with another tl.lua", () => {
  const bundled = join(here, "..", "vendor", "tl.lua");
  const parsed = parseTeal("local x = 1\n", "x.tl", { lua, tl: bundled });
  assert.ok(parsed.tokens.some((t) => t.tk === "x"));
});

test("ignore preserves multiline source and consumes internal comments once", async () => {
  const raw = "-- prettier-ignore\nlocal x = {\n  a=  1, -- hey\n b=2\n} -- trailing\n";
  const result = await format(raw + "local y=3");
  expect(result).toBe(raw + "local y = 3\n");
  expect(await format(result)).toBe(result);
});

test("ignore applies to individual fields, entries and arguments", async () => {
  const input =
    "local record R\n-- prettier-ignore\nx:   string\ny:number\nend\nlocal t={\n-- prettier-ignore\na=  2,b=3}\nfoo(\n-- prettier-ignore\na +  b,  3)";
  const result = await format(input);
  expect(result).toContain("x:   string\n\ty: number");
  expect(result).toContain("a=  2,\n\tb = 3");
  expect(result).toContain("a +  b,\n\t3");
  expect(await format(result)).toBe(result);
});

const range = (text: string, selection: string) => {
  const rangeStart = text.indexOf(selection);
  return prettier.format(text, {
    parser: "teal",
    plugins: [plugin],
    rangeStart,
    rangeEnd: rangeStart + selection.length,
    ...(lua ? { tealLua: lua } : {}),
  });
};

test("ranges use UTF-16 positions and preserve surrounding statements", async () => {
  const input = 'local s="🌿" local a=1\nlocal b=2\nlocal c=3';
  expect(await range(input, "a=1\nlocal b")).toBe('local s="🌿" local a = 1\nlocal b = 2\nlocal c=3');
});

test("nested ranges respect ignore directives and preserve indentation", async () => {
  const input = "if x then\n    -- prettier-ignore\n    local a=1\n    local b=2 -- tail\nend\n";
  expect(await range(input, "a=1")).toBe(input);
  expect(await range(input, "b=2")).toBe(input.replace("b=2", "b = 2"));
  expect(await range(input, "a=1\n    local b")).toBe(input.replace("b=2", "b = 2"));
});

test("concurrent requests keep syntax errors and large responses separate", async () => {
  const large = "🌿".repeat(20000);
  await Promise.all([
    expect(format("local =", "broken.tl")).rejects.toThrow(/broken\.tl:1:/),
    expect(format('local s="' + large + '"')).resolves.toBe('local s = "' + large + '"\n'),
    expect(format("local after=3")).resolves.toBe("local after = 3\n"),
  ]);
});

test("the worker loads a custom compiler once and recovers from a missing interpreter", async () => {
  const dir = mkdtempSync(join(tmpdir(), "teal-worker-"));
  try {
    const tealTl = join(dir, "compiler.lua");
    const log = join(dir, "loads");
    const bundled = join(here, "..", "vendor", "tl.lua");
    writeFileSync(
      tealTl,
      `local f = assert(io.open(${JSON.stringify(log)}, "a"))
f:write("load")
f:close()
return dofile(${JSON.stringify(bundled)})`,
    );
    const opts = { parser: "teal", plugins: [plugin], tealTl, ...(lua ? { tealLua: lua } : {}) };
    await Promise.all(
      [1, 2, 3].map(async (i) => {
        expect(await prettier.format("local a=" + i, opts)).toBe("local a = " + i + "\n");
      }),
    );
    expect(readFileSync(log, "utf8")).toBe("load");
    await expect(prettier.format("local a=1", { ...opts, tealLua: "no-such-lua-here" })).rejects.toThrow(
      /no Lua interpreter found/,
    );
    expect(await format("local a=2")).toBe("local a = 2\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
