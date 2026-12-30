// Prettier plugin for Teal (.tl and .d.tl). Parsing runs tl's own lexer and parser under Lua (parse.lua), so the
// formatter accepts exactly what the compiler accepts; printing is printer.ts.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Parser, Plugin, Printer, SupportLanguage, SupportOptions } from "prettier";
import type { Comment, Node, Program, Token } from "./ast.ts";
import { parseAsync } from "./worker.ts";
import { formatRange } from "./range.ts";
import { printProgram } from "./printer.ts";

const here = dirname(fileURLToPath(import.meta.url));

// The tl.lua this package ships (vendor/tl.lua, beside src/ in the repo and beside lib/ in the package).
export const BUNDLED_TL = join(here, "..", "vendor", "tl.lua");

// Interpreters tried, in order, when `tealLua` is not set. tl runs on LuaJIT and on Lua 5.1 to 5.4.
const DEFAULT_INTERPRETERS = ["luajit", "lua"];

// What parse.lua prints: the program without the print width Prettier adds.
export type ParseResult = Omit<Program, "printWidth">;

// How to run the parser: which Lua interpreter, and which tl.lua.
export interface ParseOptions {
  // A Lua interpreter on PATH or a path to one. Unset: `luajit`, then `lua`.
  lua?: string | undefined;
  // A tl.lua to parse with instead of the bundled one, so the formatter matches a project's pinned compiler.
  // A relative path is resolved against the working directory.
  tl?: string | undefined;
}

// The root Prettier sees.
interface TealRoot {
  type: "teal";
  ast: Node;
  tokens: Token[];
  teal_comments: Comment[];
}

// The top-level shape of parse.lua's JSON; the tree beneath `ast` is trusted to be tl's.
const isParseResult = (v: unknown): v is ParseResult =>
  typeof v === "object" &&
  v !== null &&
  "ast" in v &&
  typeof v.ast === "object" &&
  v.ast !== null &&
  "tokens" in v &&
  Array.isArray(v.tokens) &&
  "comments" in v &&
  Array.isArray(v.comments);

// The most one parse may take. The largest file in the repo parses in well under a second; a parse still running after
// this is stuck, and failing names the file instead of hanging `prettier --write` forever.
const PARSE_TIMEOUT_MS = 60_000;

// The parse.lua JSON for `text` ({ ast, tokens, comments }). A syntax error throws `file:line:col: message`.
//
// The text goes to parse.lua in a temporary file, not on stdin. Piped through `execFileSync`'s `input`, a file now and
// then never reached end of input inside a large formatting run: parse.lua sat in `fread` on stdin and Prettier in
// `spawnSync`, both idle, for 20-40 minutes. Run alone, the same call never hung. A file has no end-of-input to lose.
export function parseTeal(text: string, filepath = "stdin.tl", options: ParseOptions = {}): ParseResult {
  const tl = options.tl ? resolve(options.tl) : BUNDLED_TL;
  const interpreters = options.lua ? [options.lua] : DEFAULT_INTERPRETERS;
  let out: string | undefined;
  const dir = mkdtempSync(join(tmpdir(), "teal-parse-"));
  const source = join(dir, "source.tl");
  try {
    writeFileSync(source, text);
    for (const lua of interpreters) {
      try {
        out = execFileSync(lua, [join(here, "parse.lua"), tl, filepath, source], {
          encoding: "utf8",
          maxBuffer: 1 << 30,
          stdio: ["ignore", "pipe", "pipe"],
          timeout: PARSE_TIMEOUT_MS,
        });
        break;
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        // Not installed: try the next interpreter, or say what to install after the last.
        if ("code" in err && err.code === "ENOENT") continue;
        if ("signal" in err && err.signal === "SIGTERM") {
          throw new Error(`${filepath}: parse.lua did not finish in ${PARSE_TIMEOUT_MS / 1000} s`);
        }
        const stderr = "stderr" in err && typeof err.stderr === "string" ? err.stderr : "";
        throw new Error((stderr || err.message).trim());
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return decode(out, interpreters);
}

function decode(out: string | undefined, interpreters: string[]): ParseResult {
  if (out === undefined) {
    throw new Error(
      `prettier-plugin-teal: no Lua interpreter found (tried ${interpreters.join(", ")}). ` +
        "Install LuaJIT or Lua 5.1-5.4, or set the tealLua option to one.",
    );
  }
  const parsed: unknown = JSON.parse(out);
  if (typeof parsed === "string") throw new Error(parsed);
  if (!isParseResult(parsed)) throw new Error("prettier-plugin-teal: parse.lua printed no AST");
  return parsed;
}

export const languages: SupportLanguage[] = [{ name: "Teal", parsers: ["teal"], extensions: [".tl"] }];

// Options a Prettier config can set for .tl files.
export const options: SupportOptions = {
  tealLua: {
    type: "string",
    category: "Teal",
    default: undefined,
    description: "The Lua interpreter that runs tl's parser: a command on PATH or a path. Default: luajit, then lua.",
  },
  tealTl: {
    type: "string",
    category: "Teal",
    default: undefined,
    description: "A tl.lua to parse with instead of the bundled one (tl 0.24.8), relative to the working directory.",
  },
};

// The options above as Prettier hands them to the parser.
interface TealOptions {
  filepath?: string;
  tealLua?: string;
  tealTl?: string;
}

async function parseFile(text: string, opts: TealOptions) {
  const interpreters = opts.tealLua ? [opts.tealLua] : DEFAULT_INTERPRETERS;
  const tl = opts.tealTl ? resolve(opts.tealTl) : BUNDLED_TL;
  return decode(await parseAsync(text, opts.filepath ?? "stdin.tl", interpreters, tl, PARSE_TIMEOUT_MS), interpreters);
}

export const parsers: Record<string, Parser<TealRoot>> = {
  teal: {
    // Prettier 3 only recognizes built-in parsers in calculateRange. Its range path
    // retains the preprocessed text when no source elements are recognized.
    async preprocess(text, opts) {
      if (!opts.rangeStart && (opts.rangeEnd ?? Infinity) >= text.length) return text;
      return formatRange(text, await parseFile(text, opts), opts);
    },
    // Keep comments out of Prettier’s automatic comment attachment.
    parse: async (text, prettierOptions) => {
      const opts = prettierOptions as TealOptions;
      const { ast, tokens, comments } = await parseFile(text, opts);
      return { type: "teal", ast, tokens, teal_comments: comments };
    },
    astFormat: "teal",
    locStart: () => 0,
    locEnd: () => 0,
  },
};

export const printers: Record<string, Printer<TealRoot>> = {
  teal: {
    print: (path, options) => {
      const node = path.node;
      return printProgram({
        source: options.originalText,
        ast: node.ast,
        tokens: node.tokens,
        comments: node.teal_comments,
        // The width the CLI prints at, so a comment longer than it can be reflowed (comment-text.ts, filledComment).
        printWidth: options.printWidth,
      });
    },
    getVisitorKeys: () => [],
  },
};

const plugin: Plugin<TealRoot> = { languages, options, parsers, printers };
export default plugin;
