import { doc, type ParserOptions } from "prettier";
import type { Node, Program } from "./ast.ts";
import { StatementPrinter } from "./statement-printer.ts";

// Choose the innermost statement block containing the selection. Work from
// sibling boundaries because tl omits end positions on many statements.
export function formatRange(source: string, program: Program, options: ParserOptions): string {
  const printer = new StatementPrinter({ ...program, source, printWidth: options.printWidth });
  const selected = source.slice(options.rangeStart, options.rangeEnd);
  if (!selected.trim()) return source;
  const start = options.rangeStart + selected.search(/\S/);
  const end = options.rangeStart + selected.trimEnd().length;

  function visit(value: unknown): string | undefined {
    if (!value || typeof value !== "object") return;
    if ("kind" in value && value.kind === "statements") {
      const node = value as Node;
      const items = printer.statementItems(node);
      const close = node === program.ast ? program.tokens.length - 1 : printer.endTok(node);
      const spans = items.map((item, i) => {
        const last = (items[i + 1]?.tok ?? close) - 1;
        return { from: printer.offset(item.tok), to: printer.offset(last) + printer.keyword(last).length };
      });
      if (node !== program.ast && (start < (spans[0]?.from ?? Infinity) || end > (spans.at(-1)?.to ?? -1))) return;
      const first = spans.findIndex((span) => span.to > start);
      const last = spans.findLastIndex((span) => span.from < end);
      if (first < 0 || last < first) return;
      const left = spans[first]!,
        right = spans[last]!;
      if (first === last) {
        if (printer.ignored(items[first]!.tok)) return source;
        const nested = visit(node["@"]?.[first]);
        if (nested !== undefined) return nested;
      }
      const after = items[last + 1]?.tok ?? close;
      printer.take(items[first]!.tok);
      // The comments attached to the following token stay in the untouched suffix.
      printer.comments = program.comments.filter((c) => c.tok < after);
      const { body } = printer.block(items.slice(first, last + 1), after, { top: true });
      const prefix = source.slice(0, left.from);
      const indent = prefix.slice(prefix.lastIndexOf("\n") + 1).match(/^[ \t]*/)?.[0] ?? "";
      let width = 0;
      for (const c of indent) width += c === "\t" ? options.tabWidth - (width % options.tabWidth) : 1;
      const aligned = doc.builders.addAlignmentToDoc(body, width, options.tabWidth);
      const result = doc.printer
        .printDocToString(aligned, {
          printWidth: options.printWidth,
          tabWidth: options.tabWidth,
          useTabs: options.useTabs ?? false,
        })
        .formatted.trim();
      return prefix + result + source.slice(right.to);
    }
    for (const child of Object.values(value)) {
      const result = visit(child);
      if (result !== undefined) return result;
    }
    return;
  }
  return visit(program.ast) ?? source;
}
