// Line breaking around comments: printing comments in source order, blocks of statements or members, and the bracketed
// comma lists. Every comment is printed where the cursor reaches it, so none is dropped or reordered: a comment on the
// same line as the token before it trails that line, any other comment gets its own line before the next item or before
// the closing token, and at most one blank line is kept wherever the source had one or more.
import { doc } from "prettier";
import type { Doc } from "prettier";
import type { Node } from "./ast.ts";
import { kids } from "./ast.ts";
import { filledComment, filledWords, columns, verbatim } from "./comment-text.ts";
import { Cursor } from "./cursor.ts";

const { group, indent, line, softline, hardline, join, ifBreak, lineSuffix, breakParent } = doc.builders;

// A line of a block: its first token, and its doc (built in source order).
export interface BlockItem {
  tok: number;
  build: () => Doc;
}

// An item of a comma-separated list: own-line comments before it, the item, comments trailing it.
export interface ListPart {
  lead: Doc[];
  doc: Doc;
  trail: Doc[];
  blank: boolean;
}

export interface List {
  head: Doc[];
  parts: ListPart[];
  dangling: Doc[];
}

export interface BlockOptions {
  closer?: Doc;
  inline?: boolean;
}

export interface DelimitedOptions {
  comma: boolean;
  shouldBreak?: boolean;
  spaced?: boolean;
}

// A block's statements measured in break mode, even inside a call argument printed flat; otherwise a later group on a
// statement's line counts as one unbreakable line and an earlier group breaks instead.
export const broken = (body: Doc[]) => group(body, { shouldBreak: true });

export abstract class Layout extends Cursor {
  // Prints one statement; the statements are the printer's top layer, which this one only lays out.
  abstract statement(s: Node): Doc;

  // --- comments ---

  directive(k: number): boolean {
    return this.comment(k).text.trim() === "-- prettier-ignore" && !this.isTrailing(k);
  }

  ignored(tok: number): boolean {
    for (let k = this.lastComment.get(tok); k !== undefined && k >= 0 && this.comment(k).tok === tok; k--) {
      if (this.directive(k)) return true;
    }
    return false;
  }

  raw(tok: number, next: number, list = false): Doc {
    this.take(next - 1);
    let last = next - 1;
    if (list && last > tok && [",", ";"].includes(this.keyword(last))) last--;
    return verbatim(this.source.slice(this.offset(tok), this.offset(last) + this.keyword(last).length));
  }

  commentDoc(k: number): Doc {
    if (this.directive(k)) return this.comment(k).text;
    // A prose comment longer than the print width is filled across lines rather than left over-long; everything else,
    // including a block comment and a directive, is printed exactly as written (filledComment). A TRAILING comment is
    // never reflowed: its `x` is a column in the code line, and a second line emitted there would land in the code.
    if (this.isTrailing(k)) return verbatim(this.comment(k).text);
    return filledComment(this.comment(k), this.printWidth);
  }

  // Whether comment `k` sits on a line wider than the print width, which is the only reason to re-wrap a run. A trailing
  // comment (`x` is then its column in the CODE line, not a tab depth) is never a paragraph line, so it never counts.
  overWidth(k: number): boolean {
    if (this.isTrailing(k)) return false;
    const c = this.comment(k);
    return columns("\t".repeat(Math.max(0, (c.x ?? 1) - 1)) + c.text.trimEnd()) > this.printWidth;
  }

  // Whether comment `k` continues the paragraph that comment `prev` is in: both own-line prose, one line apart, the same
  // kind of comment, and the same indentation. A `--!`, `---` or a blank line between them ends the run, so a directive
  // block and a divided one keep their shape.
  joinsParagraph(prev: number, k: number): boolean {
    // Only own-line comments: a trailing comment shares its line with the code before it, and joining it would pull the
    // `--` out of the line and leave the comment's words as code (which is exactly the corruption this guards).
    if (this.directive(prev) || this.directive(k) || this.isTrailing(prev) || this.isTrailing(k)) return false;
    const a = this.comment(prev);
    const b = this.comment(k);
    if (b.y !== a.y + 1) return false;
    if (b.x !== a.x) return false;
    const prose = (t: string) => /^-- (?![-=])/.test(t) && !t.includes("\n");
    return prose(a.text) && prose(b.text);
  }

  // Comments `ks`, one paragraph: joined on a space and reflowed together, so the lines come back full rather than ragged.
  // A run that already fits is left exactly as it is — the paragraph is only re-wrapped when it holds a line over the
  // width, which is when the author's break points are the thing to fix.
  paragraphDoc(ks: number[]): Doc {
    if (ks.length === 1) return this.commentDoc(ks[0] ?? 0);

    const words = ks
      .map((k) => this.comment(k).text)
      .map((t) => t.replace(/^-- ?/, ""))
      .join(" ")
      .split(/\s+/)
      .filter((w) => w !== "");
    return filledWords(words, (this.comment(ks[0] ?? 0).x ?? 1) - 1, this.printWidth);
  }

  trailingDoc(k: number): Doc {
    return [lineSuffix([" ", this.commentDoc(k)]), breakParent];
  }

  // Walks comments `ks` in order, handing each own-line paragraph to `onParagraph` (consecutive own-line prose comments
  // at the same place are one paragraph, joined and re-wrapped together: that is what turns a paragraph wrapped at 80
  // columns into full lines at this one) and each comment `isTrailing` accepts to `onTrailing`. A trailing comment, a
  // directive, or a blank line between comments ends the run.
  eachParagraph(
    ks: number[],
    isTrailing: (k: number) => boolean,
    onTrailing: (k: number) => void,
    onParagraph: (run: number[]) => void,
  ): void {
    let run: number[] = [];
    const flush = () => {
      if (run.length > 0) onParagraph(run);
      run = [];
    };
    for (const k of ks) {
      if (isTrailing(k)) {
        flush();
        onTrailing(k);
        continue;
      }
      if (run.length > 0 && !this.joinsParagraph(run[run.length - 1] ?? 0, k)) flush();
      run.push(k);
    }
    flush();
  }

  // --- blocks ---

  // A block of lines: `items` are { tok, build } (build is called in order, so nested comments stay in order),
  // `close` is the closing token. Returns { head, body, empty }: `head` holds comments trailing the line that opens the
  // block, `body` the lines each preceded by a hardline (the caller indents it).
  block(
    items: BlockItem[],
    close: number,
    { top = false }: { top?: boolean } = {},
  ): { head: Doc[]; body: Doc[]; empty: boolean } {
    const head: Doc[] = [];
    const parts: { p: Doc[]; blank: boolean }[] = [];
    let last = head;
    const add = (d: Doc, blank: boolean) => {
      const p = [d];
      parts.push({ p, blank: blank && parts.length > 0 });
      last = p;
    };
    const comments = (ks: number[]) => {
      this.eachParagraph(
        ks,
        (k) => this.isTrailing(k) && !(top && parts.length === 0),
        (k) => last.push(this.trailingDoc(k)),
        (run) => {
          // A run with nothing over the width is left exactly as written.
          if (run.some((k) => this.overWidth(k))) add(this.paragraphDoc(run), this.blankBeforeComment(run[0] ?? 0));
          else for (const k of run) add(this.commentDoc(k), this.blankBeforeComment(k));
        },
      );
    };
    for (const [i, item] of items.entries()) {
      comments(this.take(item.tok));
      add(
        this.ignored(item.tok) ? this.raw(item.tok, items[i + 1]?.tok ?? close) : item.build(),
        this.blankBeforeToken(item.tok),
      );
    }
    comments(this.take(close));
    const body: Doc[] = [];
    for (const { p, blank } of parts) body.push(hardline, blank ? hardline : "", p);
    return { head, body, empty: parts.length === 0 && head.length === 0 };
  }

  // `header` + an indented block + `closer`.
  wrapBlock(
    header: Doc,
    items: BlockItem[],
    close: number,
    { closer = "end", inline = false }: BlockOptions = {},
  ): Doc {
    const { head, body, empty } = this.block(items, close);
    if (empty && inline) return [header, " ", closer];
    return [header, head, indent(broken(body)), hardline, closer];
  }

  // Statement blocks; an empty function body stays on one line (`function() end`).
  statements(node: Node, header: Doc, { closer = "end", inline = false }: BlockOptions = {}): Doc {
    return this.wrapBlock(header, this.statementItems(node), this.endTok(node), { closer, inline });
  }

  statementItems(node: Node): BlockItem[] {
    return kids(node).map((s) => ({
      tok: this.statementStart(s),
      build: () => this.statement(s),
    }));
  }

  // The first token of a statement: declarations are positioned at their first name, after `local` or `local type`.
  statementStart(s: Node): number {
    const i = this.first(s);
    const scope = (tk: string | undefined) => tk === "local" || tk === "global";
    if (this.tk(i - 1) === "type" && scope(this.tk(i - 2))) return i - 2;
    if (scope(this.tk(i - 1))) return i - 1;
    return i;
  }

  // --- lists ---

  // Comma-separated items with their comments: [{ lead, doc, trail, blank }] plus dangling comments before `close`.
  // `head` holds comments trailing the opening bracket.
  list(nodes: Node[], close: number, print: (node: Node) => Doc): List {
    const head: Doc[] = [];
    const parts: ListPart[] = [];
    // own-line comments before an item (or the closing bracket); returns whether a blank line comes first
    const comments = (ks: number[], out: Doc[]) => {
      let blank: boolean | null = null;
      // Same paragraph rule as a statement block (`block`'s `comments`): only when one of them is over the width.
      this.eachParagraph(
        ks,
        (k) => this.isTrailing(k),
        (k) => (parts.at(-1)?.trail ?? head).push(this.trailingDoc(k)),
        (run) => {
          const gap = this.blankBeforeComment(run[0] ?? 0);
          if (blank === null) blank = gap;
          else if (gap) out.push(hardline);
          out.push(
            run.some((k) => this.overWidth(k))
              ? this.paragraphDoc(run)
              : join(
                  hardline,
                  run.map((k) => this.commentDoc(k)),
                ),
            hardline,
          );
        },
      );
      return blank as boolean | null;
    };
    for (const [i, node] of nodes.entries()) {
      const lead: Doc[] = [];
      const tok = this.first(node);
      let blank = comments(this.take(tok), lead);
      if (blank === null) blank = this.blankBeforeToken(tok);
      else if (this.blankBeforeToken(tok)) lead.push(hardline);
      parts.push({
        lead,
        doc: this.ignored(tok) ? this.raw(tok, nodes[i + 1] ? this.first(nodes[i + 1]) : close, true) : print(node),
        trail: [],
        blank: blank && parts.length > 0,
      });
    }
    const dangling: Doc[] = [];
    const blank = comments(this.take(close), dangling);
    if (dangling.length) {
      // the lines are printed as [line, comment, hardline, ...]: move the hardlines in front
      dangling.pop();
      dangling.unshift(parts.length ? [hardline, blank ? hardline : ""] : "");
      dangling.push(breakParent);
    }
    return { head, parts, dangling };
  }

  // `open items close` from list(): one line, or one item per line.
  delimited(
    open: Doc,
    { head, parts, dangling }: List,
    close: Doc,
    { comma, shouldBreak = false, spaced = false }: DelimitedOptions,
  ): Doc {
    const n = parts.length;
    const items = parts.map((p, i) => [
      i > 0 ? [line, p.blank ? [softline, breakParent] : ""] : "",
      p.lead,
      p.doc,
      i < n - 1 ? "," : comma ? ifBreak(",") : "",
      p.trail,
    ]);
    const edge = spaced ? line : softline;
    // only comments trailing the opening bracket: one line break before the closing one
    if (n === 0 && dangling.length === 0 && head.length > 0) return group([open, head, softline, close]);
    return group([open, head, indent([edge, items, dangling]), edge, close], {
      shouldBreak,
    });
  }
}
