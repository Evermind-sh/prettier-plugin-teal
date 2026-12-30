// The printer's view of the source: the token list, node positions, and where each comment sits relative to the tokens
// around it. Nothing here builds a doc; layout.ts and the printers above it ask these questions while they print.
import type { Comment, Positioned, Program, Token } from "./ast.ts";
import { fail, need } from "./ast.ts";
import { REFLOW_WIDTH } from "./comment-text.ts";

// The keywords that open a type body closed by `end`.
export const OPENERS = new Set(["record", "enum", "interface"]);

const newlines = (s: string) => {
  let n = 0;
  for (let i = s.indexOf("\n"); i >= 0; i = s.indexOf("\n", i + 1)) n++;
  return n;
};

export class Cursor {
  tokens: Token[];
  comments: Comment[];
  // The index of the first comment not yet printed.
  next: number;
  printWidth: number;
  pos: Map<string, number>;
  endPos: Map<string, number>;
  firstMemo: WeakMap<object, number>;
  lastComment: Map<number, number>;

  source: string;
  private offsets?: number[];

  constructor({ tokens, comments, printWidth, source = "" }: Program) {
    this.source = source;
    this.tokens = tokens;
    this.comments = comments;
    this.printWidth = printWidth ?? REFLOW_WIDTH;
    this.next = 0;
    this.pos = new Map(tokens.map((t, i) => [`${t.y}:${t.x}`, i]));
    // end positions (`xend`, `yend`) point at a token's last character
    this.endPos = new Map(tokens.map((t, i) => [`${t.y}:${t.x + t.tk.length - 1}`, i]));
    this.firstMemo = new WeakMap();
    // the last comment attached to each token
    this.lastComment = new Map();
    comments.forEach((c, k) => this.lastComment.set(c.tok, k));
  }

  // tl columns count UTF-8 bytes. Prettier and String.slice use UTF-16 offsets.
  // Walk forward once, only for files with an ignore directive or a range.
  offset(i: number): number {
    if (!this.offsets) {
      const bytes = Buffer.from(this.source);
      let line = 1,
        start = 0,
        previous = 0,
        offset = 0;
      this.offsets = this.tokens.map((t) => {
        if (t.kind === "$EOF$") return this.source.length;
        while (line < t.y) {
          start = bytes.indexOf(10, start) + 1;
          line++;
        }
        const at = start + t.x - 1;
        offset += bytes.toString("utf8", previous, at).length;
        previous = at;
        return offset;
      });
    }
    return need(this.offsets[i], "source offset", this.token(i));
  }

  // --- tokens and positions ---

  token(i: number): Token {
    return need(this.tokens[i], `token ${i}`, {});
  }

  comment(k: number): Comment {
    return need(this.comments[k], `comment ${k}`, {});
  }

  tk(i: number | undefined): string | undefined {
    return i === undefined ? undefined : this.tokens[i]?.tk;
  }

  // The text of token `i`, which exists.
  keyword(i: number): string {
    return this.token(i).tk;
  }

  tokAt(node: unknown): number | undefined {
    return typeof node === "object" && node !== null && "y" in node && typeof node.y === "number"
      ? this.pos.get(`${node.y}:${"x" in node ? String(node.x) : undefined}`)
      : undefined;
  }

  tokEnd(i: number): number {
    const t = this.token(i);
    return t.y + newlines(t.tk);
  }

  commentEnd(k: number): number {
    const c = this.comment(k);
    return c.y + newlines(c.text);
  }

  // The line where the source before comment `k` ends: the comment before it on the same token, or the token before.
  beforeComment(k: number): number {
    const c = this.comment(k);
    if (k > 0 && this.comment(k - 1).tok === c.tok) return this.commentEnd(k - 1);
    return c.tok > 0 ? this.tokEnd(c.tok - 1) : 0;
  }

  // The line where the source before token `i` (and its comments) ends.
  beforeToken(i: number): number {
    const k = this.lastComment.get(i);
    if (k !== undefined) return this.commentEnd(k);
    return i > 0 ? this.tokEnd(i - 1) : 0;
  }

  isTrailing(k: number): boolean {
    return this.comment(k).tok > 0 && this.comment(k).y === this.beforeComment(k);
  }

  blankBeforeComment(k: number): boolean {
    return this.comment(k).y - this.beforeComment(k) >= 2;
  }

  blankBeforeToken(i: number): boolean {
    return this.token(i).y - this.beforeToken(i) >= 2;
  }

  // The first token of a node: the smallest token index over every positioned node beneath it. Tuple nodes are
  // skipped because their positions don't point at their first token.
  first(node: unknown): number {
    if (node == null || typeof node !== "object") return Infinity;
    const memo = this.firstMemo.get(node);
    if (memo !== undefined) return memo;
    let min = Infinity;
    if (!("typename" in node) || node.typename !== "tuple") {
      const i = this.tokAt(node);
      if (i !== undefined) min = i;
    }
    for (const v of Object.values(node)) {
      if (v && typeof v === "object") min = Math.min(min, this.first(v));
    }
    this.firstMemo.set(node, min);
    return min;
  }

  // The closing token recorded on a node (`end`, `)`, `}`, `until`, `else`, EOF).
  endTok(node: Positioned): number {
    const i = this.endPos.get(`${node.yend}:${node.xend}`) ?? this.pos.get(`${node.yend}:${node.xend}`);
    if (i === undefined) return fail("a node without an end position", node);
    return i;
  }

  // The `end` matching the record, enum or interface keyword at token `i`.
  matchEnd(i: number): number {
    if (this.tk(i) === "enum") {
      while (!(this.tk(i) === "end" && this.token(i).kind === "keyword")) i++;
      return i;
    }
    let depth = 0;
    for (; i < this.tokens.length; i++) {
      const t = this.token(i);
      if (t.kind === "keyword" && t.tk === "end") {
        if (--depth === 0) return i;
      } else if (this.opensBlock(i)) {
        depth++;
      }
    }
    return fail("a record without `end`");
  }

  // Whether token `i` starts a nested record, enum or interface (rather than naming a field or argument).
  opensBlock(i: number): boolean {
    const t = this.token(i);
    if (t.kind !== "identifier" || !OPENERS.has(t.tk)) return false;
    const before = this.tk(i - 1);
    const after = this.tk(i + 1);
    return !(after !== undefined && [":", "?", ",", ")", "..."].includes(after)) && before !== "." && before !== ":";
  }

  // Every unprinted comment up to and including those attached to token `i`, as indices.
  take(i: number): number[] {
    const out: number[] = [];
    while (this.next < this.comments.length && this.comment(this.next).tok <= i) out.push(this.next++);
    return out;
  }

  hasCommentsIn(from: number | undefined, to: number): boolean {
    for (let k = this.next; k < this.comments.length && this.comment(k).tok <= to; k++) {
      if (from !== undefined && this.comment(k).tok > from) return true;
    }
    return false;
  }
}
