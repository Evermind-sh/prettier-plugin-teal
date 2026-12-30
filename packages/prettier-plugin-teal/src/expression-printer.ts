// Expressions: operators and their chains, calls, table constructors, function expressions and the parameter lists they
// share with function statements.
import { doc } from "prettier";
import type { Doc } from "prettier";
import type { Node } from "./ast.ts";
import { fail, kids, need } from "./ast.ts";
import { verbatim } from "./comment-text.ts";
import { TypePrinter } from "./type-printer.ts";

const { conditionalGroup, indent, line, join } = doc.builders;

// A table constructor, and the same table forced onto one item per line (for hugging a last call argument).
interface TableDocs {
  doc: Doc;
  expanded: Doc;
}

export abstract class ExpressionPrinter extends TypePrinter {
  // --- node accessors ---

  // The source text of a name, variable, literal or argument.
  text(n: Node): string {
    return need(n.tk, "a token", n);
  }

  body(s: Node): Node {
    return need(s.body, "a block", s);
  }

  exp(s: Node): Node {
    return need(s.exp, "an expression", s);
  }

  operand(e: Node, which: "e1" | "e2"): Node {
    return need(e[which], "an operand", e);
  }

  // --- expressions ---

  exprs(nodes: Node[]): Doc {
    return join(
      ", ",
      nodes.map((n) => this.expr(n)),
    );
  }

  expr(e: Node): Doc {
    switch (e.kind) {
      case "string":
      case "integer":
      case "number":
        return verbatim(this.text(e));
      case "boolean":
      case "nil":
      case "...":
      case "variable":
      case "identifier":
      case "type_identifier":
        return this.text(e);
      case "paren":
        return ["(", this.expr(this.operand(e, "e1")), ")"];
      case "literal_table":
        return this.table(e).doc;
      case "function":
        return this.statements(this.body(e), ["function", this.signature(e)], {
          inline: true,
        });
      case "op":
        return this.op(e);
      default:
        return fail(`expression ${e.kind}`, e);
    }
  }

  op(e: Node): Doc {
    const { op, arity } = need(e.op, "an operator", e);
    const e1 = this.operand(e, "e1");
    if (arity === 1) {
      const space = op === "not" || (op === "-" && e1.kind === "op" && e1.op?.op === "-") ? " " : "";
      return [op, space, this.expr(e1)];
    }
    const e2 = this.operand(e, "e2");
    switch (op) {
      case ".":
        return [this.expr(e1), ".", this.text(e2)];
      case ":":
        return [this.expr(e1), ":", this.text(e2)];
      case "@index":
        return [this.expr(e1), "[", this.expr(e2), "]"];
      case "@funcall":
        return [this.expr(e1), this.call(e2)];
      case "as":
      case "is":
        return [this.expr(e1), " ", op, " ", this.type(need(e2.casttype, "a cast type", e2))];
      default:
        return this.binary(e, op);
    }
  }

  // A chain of one binary operator, breaking before each operator (indented) when it doesn't fit. The
  // conditionalGroup keeps a function or broken table inside an operand from breaking the whole chain.
  binary(e: Node, op: string): Doc {
    const operands: Node[] = [];
    const flatten = (n: Node) => {
      if (n.kind === "op" && n.op?.arity === 2 && n.op.op === op) {
        flatten(this.operand(n, "e1"));
        flatten(this.operand(n, "e2"));
      } else {
        operands.push(n);
      }
    };
    flatten(e);
    const [head = "", ...rest] = operands.map((n) => this.expr(n));
    const broken = [head, indent(rest.map((d) => [line, op, " ", d]))];
    // a trailing function or table (`o.now or function() … end`) stays on the operator's line, body unindented
    const block = (n: Node | undefined) => n?.kind === "function" || n?.kind === "literal_table";
    if (!block(operands.at(-1)) || operands.slice(0, -1).some(block)) return conditionalGroup([broken]);
    return conditionalGroup([[head, rest.map((d) => [" ", op, " ", d])], broken]);
  }

  // Call arguments: `(a, b)`, or a string or table written without parentheses.
  call(e2: Node): Doc {
    const args = kids(e2);
    if (e2.tk !== "(") return this.expr(need(args[0], "an argument", e2));
    const open = this.tokAt(e2);
    const close = this.endTok(e2);
    if (args.length === 0 && !this.hasCommentsIn(open, close)) {
      this.take(close);
      return "()";
    }
    // comments between the arguments (rather than inside one) need the one-per-line layout
    const edges = new Set([...args.map((n) => this.first(n)), close]);
    const commented = this.comments.slice(this.next).some((c) => c.tok <= close && edges.has(c.tok));
    const last = args.at(-1);
    const lastTable = last?.kind === "literal_table";
    // set by the list's callback below, which TypeScript can't follow
    let table = null as TableDocs | null;
    const list = this.list(args, close, (n) => {
      if (n === last && lastTable && !commented) {
        table = this.table(n);
        return table.doc;
      }
      return this.expr(n);
    });
    const plain = this.delimited("(", list, ")", { comma: false });
    if (commented) return plain;
    // a conditionalGroup measures only up to the first forced line break, so a function argument's body doesn't
    // break the argument list around it
    const docs = list.parts.map((p) => p.doc);
    const flat = ["(", join(", ", docs), ")"];
    const broken = this.delimited("(", list, ")", {
      comma: false,
      shouldBreak: true,
    });
    const others = args.slice(0, -1).some((n) => n.kind === "function" || n.kind === "literal_table");
    if (!table || others) return conditionalGroup([flat, broken]);
    const hugged = ["(", ...docs.slice(0, -1).map((d) => [d, ", "]), table.expanded, ")"];
    return conditionalGroup([flat, hugged, broken]);
  }

  // A table constructor; `expanded` is the same table forced onto one item per line (for hugging a last argument).
  table(e: Node): TableDocs {
    const items = kids(e);
    const open = need(this.tokAt(e), "a table position", e);
    const close = this.endTok(e);
    if (items.length === 0 && !this.hasCommentsIn(open, close)) {
      this.take(close);
      return { doc: "{}", expanded: "{}" };
    }
    // like Prettier's objects: a table written with a newline after `{` stays broken
    const next = this.lastComment.has(open + 1) ? this.comments[this.next]?.y : this.token(open + 1).y;
    const shouldBreak = (next ?? this.token(open + 1).y) > this.token(open).y;
    const list = this.list(items, close, (item) => this.tableItem(item));
    return {
      doc: this.delimited("{", list, "}", {
        comma: true,
        spaced: true,
        shouldBreak,
      }),
      expanded: this.delimited("{", list, "}", {
        comma: true,
        spaced: true,
        shouldBreak: true,
      }),
    };
  }

  tableItem(item: Node): Doc {
    const value = this.expr(need(item.value, "a table value", item));
    const typed = item.itemtype ? [": ", this.type(item.itemtype)] : "";
    switch (item.key_parsed) {
      case "implicit":
        return value;
      case "short":
        return [this.text(item), typed, " = ", value];
      case "long":
        return ["[", this.expr(need(item.key, "a table key", item)), "]", typed, " = ", value];
      default:
        return fail(`table item ${item.key_parsed}`, item);
    }
  }

  // --- functions ---

  // `<T>(params): rets` of a function statement or expression.
  signature(f: Node): Doc {
    const args = need(f.args, "parameters", f);
    const params = kids(args).filter((a) => !(f.is_method && a.is_self));
    const close = this.endTok(args);
    let paramsDoc: Doc;
    if (params.length === 0 && !this.hasCommentsIn(this.tokAt(args), close)) {
      this.take(close);
      paramsDoc = "()";
    } else {
      paramsDoc = this.delimited(
        "(",
        this.list(params, close, (a) => this.param(a)),
        ")",
        { comma: false },
      );
    }
    return [this.typeargs(f.typeargs), paramsDoc, this.rets(f.rets)];
  }

  param(a: Node): Doc {
    const tk = this.text(a);
    if (a.kind === "identifier") return tk;
    const name: Doc = tk === "..." ? "..." : a.opt ? [tk, "?"] : tk;
    return a.argtype ? [name, ": ", this.paramType(a.argtype)] : name;
  }
}
