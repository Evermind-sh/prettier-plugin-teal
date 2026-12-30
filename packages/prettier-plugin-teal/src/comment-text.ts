// The text of comments, apart from where they sit in the source: printing one exactly as written, and re-wrapping a
// prose comment that runs past the print width. Pure functions of strings; the cursor decides which comments get here.
import { doc } from "prettier";
import type { Doc } from "prettier";
import type { Comment } from "./ast.ts";

const { hardline, join, literallineWithoutBreakParent } = doc.builders;

// The print width, in columns with a tab counted as four.
export const REFLOW_WIDTH = 120;

// Text that may span lines (long strings and comments), printed exactly as written.
export const verbatim = (s: string): Doc => (s.includes("\n") ? join(literallineWithoutBreakParent, s.split("\n")) : s);

// A line's width the way Prettier counts it: a tab is four columns.
export const columns = (line: string): number => line.replace(/\t/g, "    ").length;

// A prose comment longer than the print width, wrapped into several `-- ` lines that keep every word.
//
// The indent comes from the comment's source column (`c.x`, 1-based): the printer emits a comment inside the caller's
// `indent`, and every file here is already formatted, so the source column is the column the wrapped lines will land in.
//
// A comment is left exactly as written when a break could change it: a block comment (its newlines are the author's), a
// rule of `-` or `=` characters, a line with nothing to break at, and a run of one word that would have to be split. A
// trailing `--` on a code line is short by definition and never reaches here.
export const filledWords = (words: string[], depth: number, width: number, lead = "-- "): Doc => {
  const indent = "\t".repeat(Math.max(0, depth));
  const room = width - columns(indent + lead);
  // No room for even a marker: one comment line, still a comment, rather than its words printed as code.
  if (room <= 0) return lead + words.join(" ");

  const out: string[] = [];
  let cur = lead;
  for (const w of words) {
    const cand = cur === lead ? lead + w : `${cur} ${w}`;
    if (columns(cand) <= columns(lead) + room) {
      cur = cand;
      continue;
    }
    // One word that cannot fit: leave it on a line of its own rather than split the word.
    if (cur === lead) {
      out.push(cur + w);
      cur = lead;
      continue;
    }
    out.push(cur);
    cur = lead + w;
  }
  if (cur !== lead) out.push(cur);
  // A word too long for any line already sits alone on its own; every other line fits, so the paragraph stays wrapped.
  return join(hardline, out);
};

export const filledComment = (c: Comment, width: number): Doc => {
  const lines = c.text.split("\n");
  const line = lines.length === 1 ? lines[0] : undefined;
  if (line === undefined) return verbatim(c.text);
  // `x` is 1-based and counts a tab as one column, and the printer emits a comment inside the enclosing block's
  // `indent`, so the tab count is the depth: expanded to the formatter's tabWidth it is where the wrapped lines land.
  const depth = Math.max(0, (c.x ?? 1) - 1);
  const indent = "\t".repeat(depth);
  if (columns(indent + line.trimStart()) <= width) return verbatim(c.text);
  const m = /^\s*(--!?)\s?(.*)$/.exec(line);
  if (!m) return verbatim(c.text);
  const marker = m[1] ?? "--";
  const trimmed = (m[2] ?? "").trim();
  if (!/\s/.test(trimmed) || /^[-=]+$/.test(trimmed)) return verbatim(c.text);
  // `--` keeps its marker; a prose comment gets the `-- ` Prettier prints anyway.
  return filledWords(trimmed.split(/\s+/), depth, width, marker === "--!" ? "--! " : "-- ");
};
