// Prints the AST from parse.lua as a Prettier doc. The printer walks the tree itself (rather than through Prettier's
// AstPath) because tl's AST is lossy: argument names in function types, enum member order, `type X = record` vs
// `record X` and source parentheses on return types are read back from the token list by position.
//
// Comments come from the tokens (each is attached to the token after it) and are printed by a cursor in source order,
// so none is dropped or reordered: a comment on the same line as the token before it trails that line, any other
// comment gets its own line before the next statement, field, table item or argument, or before the closing token of
// its block. At most one blank line is kept wherever the source had one or more.
//
// The printer is a chain of classes, one per layer of the grammar, each extending the one below it:
//   Cursor (cursor.ts)               tokens, positions and where each comment sits
//   Layout (layout.ts)               comments, blocks and bracketed lists, with their line breaks
//   TypePrinter (type-printer.ts)    types, signatures' type parts, record, interface and enum declarations
//   ExpressionPrinter                operators, calls, tables, functions
//   StatementPrinter                 statements and the program
import type { Doc } from "prettier";
import type { Program } from "./ast.ts";
import { StatementPrinter } from "./statement-printer.ts";

export function printProgram(root: Program): Doc {
  return new StatementPrinter(root).program(root.ast);
}
