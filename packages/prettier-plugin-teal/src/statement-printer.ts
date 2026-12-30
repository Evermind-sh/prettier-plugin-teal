// Statements: declarations, assignments, control flow, function statements and `type` statements, and the program that
// holds them. The top layer: it only chooses what each statement prints as, and leaves the pieces to the layers below.
import { doc } from "prettier";
import type { Doc } from "prettier";
import type { Node } from "./ast.ts";
import { fail, kids, need } from "./ast.ts";
import { ExpressionPrinter } from "./expression-printer.ts";
import { broken } from "./layout.ts";

const { indent, hardline, join } = doc.builders;

export class StatementPrinter extends ExpressionPrinter {
  program(ast: Node): Doc {
    const close = this.tokens.length - 1;
    const { body } = this.block(this.statementItems(ast), close, {
      top: true,
    });
    // drop the leading hardline; the file ends with one newline
    return body.length ? [body.slice(1), hardline] : "";
  }

  statement(s: Node): Doc {
    switch (s.kind) {
      case "local_declaration":
      case "global_declaration":
        return this.declaration(s, s.kind === "local_declaration" ? "local " : "global ");
      case "assignment":
        return [this.exprs(kids(s.vars)), " = ", this.exprs(kids(s.exps))];
      case "local_function":
        return this.functionDef(s, ["local function ", this.fnName(s)]);
      case "global_function":
        // `function f` assigning an earlier `local f` parses as a global function too
        return this.functionDef(s, [this.tk(this.first(s)) === "global" ? "global " : "", "function ", this.fnName(s)]);
      case "record_function":
        return this.functionDef(s, [
          "function ",
          this.expr(need(s.fn_owner, "a method owner", s)),
          s.is_method ? ":" : ".",
          this.fnName(s),
        ]);
      case "local_type":
      case "global_type":
        return this.typeStatement(s);
      case "if":
        return this.ifStatement(s);
      case "while":
        return this.statements(this.body(s), ["while ", this.expr(this.exp(s)), " do"]);
      case "repeat":
        return [
          this.statements(this.body(s), "repeat", {
            closer: "until",
          }),
          " ",
          this.expr(this.exp(s)),
        ];
      case "fornum": {
        const range: Doc[] = [this.expr(need(s.from, "a for start", s)), ", ", this.expr(need(s.to, "a for limit", s))];
        if (s.step) range.push(", ", this.expr(s.step));
        return this.statements(this.body(s), [
          "for ",
          this.text(need(s.var, "a for variable", s)),
          " = ",
          range,
          " do",
        ]);
      }
      case "forin":
        return this.statements(this.body(s), [
          "for ",
          join(
            ", ",
            kids(s.vars).map((v) => this.text(v)),
          ),
          " in ",
          this.exprs(kids(s.exps)),
          " do",
        ]);
      case "do":
        return this.statements(this.body(s), "do");
      case "return": {
        const exps = kids(s.exps);
        return exps.length ? ["return ", this.exprs(exps)] : "return";
      }
      case "break":
        return "break";
      case "goto":
        return ["goto ", need(s.label, "a label", s)];
      case "label":
        return ["::", need(s.label, "a label", s), "::"];
      case "op":
        return this.expr(s);
      default:
        return fail(`statement ${s.kind}`, s);
    }
  }

  // The name of a function statement.
  fnName(s: Node): string {
    return this.text(need(s.name, "a function name", s));
  }

  declaration(s: Node, keyword: string): Doc {
    const vars = kids(s.vars).map((v): Doc => (v.attribute ? [this.text(v), " <", v.attribute, ">"] : this.text(v)));
    const out: Doc[] = [keyword, join(", ", vars)];
    const types = kids(s.decltuple?.tuple);
    if (types.length) out.push(": ", this.typeList(types));
    const exps = kids(s.exps);
    if (exps.length) out.push(" = ", this.exprs(exps));
    return out;
  }

  ifStatement(s: Node): Doc {
    const out: Doc[] = [];
    kids(s.if_blocks).forEach((b, i) => {
      const header: Doc = b.exp ? [i === 0 ? "if " : "elseif ", this.expr(b.exp), " then"] : "else";
      const body = this.body(b);
      const block = this.block(this.statementItems(body), this.endTok(body));
      out.push(header, block.head, block.empty ? "" : indent(broken(block.body)), hardline);
    });
    out.push("end");
    return out;
  }

  // `local function f`, `function M:f`, … plus signature and body.
  functionDef(s: Node, head: Doc): Doc {
    return this.statements(this.body(s), [head, this.signature(s)], {
      inline: true,
    });
  }

  // `local type X = T`, `local record X … end`, `global type X`, …
  typeStatement(s: Node): Doc {
    const scope = s.kind === "local_type" ? "local " : "global ";
    const v = need(s.var, "a type name", s);
    const name = this.text(v);
    if (!s.value) return [scope, "type ", name];
    if (s.value.kind !== "newtype") return [scope, "type ", name, " = ", this.expr(s.value)];
    const at = this.tokAt(v);
    const alias = at !== undefined && this.tk(at - 1) === "type";
    return [scope, this.typeDecl(name, need(s.value.newtype, "a type", s.value), alias)];
  }
}
