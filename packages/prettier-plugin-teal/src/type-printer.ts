// Types: type expressions, function signatures' type arguments and return lists, and the record, interface and enum
// declarations that hold fields. The pieces that need an expression or a statement are left to the layers above.
import { doc } from "prettier";
import type { Doc } from "prettier";
import type { Seq, Type, TypeArg } from "./ast.ts";
import { fail, kids, need } from "./ast.ts";
import { OPENERS } from "./cursor.ts";
import { Layout } from "./layout.ts";
import type { BlockItem } from "./layout.ts";

const { fill, group, indent, line, softline, join } = doc.builders;
const { printDocToString } = doc.printer;

// Return lists longer than this fill lines instead of staying on one.
const LONG_RETS = 80;

export abstract class TypePrinter extends Layout {
  type(t: Type): Doc {
    switch (t.typename) {
      case "nominal": {
        const vals = kids(t.typevals);
        const name = need(t.names, "a type name", t).join(".");
        return vals.length ? [name, "<", this.typeList(vals), ">"] : name;
      }
      case "array":
        return ["{", this.type(need(t.elements, "an element type", t)), "}"];
      case "map":
        if (this.tk(this.tokAt(t)) === "table") return "table";
        return ["{", this.type(need(t.keys, "a key type", t)), ": ", this.type(need(t.values, "a value type", t)), "}"];
      case "tupletable":
        return ["{", this.typeList(kids(t.types)), "}"];
      case "union":
        return join(
          " | ",
          kids(t.types).map((x) => this.type(x)),
        );
      case "function":
        return this.functionType(t);
      case "generic": {
        const f = need(t.t, "a generic type", t);
        if (f.typename !== "function") fail(`generic ${f.typename}`, t);
        return this.functionType(f, t.typeargs);
      }
      case "tuple":
        return ["(", this.typeList(kids(t.tuple)), ")"];
      case "record":
      case "interface":
      case "enum": {
        const kw = this.opener(t);
        return this.compound(t, kw, this.keyword(kw));
      }
      case "any":
      case "nil":
      case "self":
      case "string":
      case "number":
      case "integer":
      case "boolean":
      case "thread":
        return t.typename;
      default:
        return fail(`type ${t.typename}`, t);
    }
  }

  // Types separated by commas.
  typeList(types: Type[]): Doc {
    return join(
      ", ",
      types.map((t) => this.type(t)),
    );
  }

  functionType(t: Type, typeargs?: Seq<TypeArg>): Doc {
    const kw = this.tokAt(t);
    if (kw !== undefined && this.tk(kw) === "function" && !["(", "<"].includes(this.tk(kw + 1) ?? ""))
      return "function";
    const types = kids(t.args?.tuple);
    const args = types.map((a, n): Doc => {
      const i = this.first(a);
      const j = this.tk(i - 1) === "(" && this.tk(i - 2) === ":" ? i - 2 : i - 1;
      let name: string | null | undefined = null;
      let opt = false;
      let prefixVa = false;
      if (this.tk(j) === ":") {
        if (this.tk(j - 1) === "?") {
          opt = true;
          name = this.tk(j - 2);
        } else if (this.tk(j - 1) === "...") {
          prefixVa = true;
        } else {
          name = this.tk(j - 1);
        }
      } else if (this.tk(j) === "?") {
        opt = true;
      }
      const doc = name || prefixVa ? this.paramType(a) : this.type(a);
      if (prefixVa) return ["...: ", doc];
      if (name) return [name, opt ? "?" : "", ": ", doc];
      if (opt) return ["?", doc];
      if (t.args?.is_va && n === types.length - 1) return [doc, "..."];
      return doc;
    });
    return [
      "function",
      this.typeargs(typeargs),
      group(["(", indent([softline, join([",", line], args)]), softline, ")"]),
      this.rets(t.rets),
    ];
  }

  // A parameter's type after its `:`, keeping source parentheses (`f: (function(): T), n: number` needs them).
  paramType(t: Type): Doc {
    const doc = this.type(t);
    const i = this.first(t);
    return this.tk(i - 1) === "(" && this.tk(i - 2) === ":" ? ["(", doc, ")"] : doc;
  }

  typeargs(t: Seq<TypeArg> | undefined): Doc {
    const args = kids(t);
    if (!args.length) return "";
    return [
      "<",
      join(
        ", ",
        args.map((a): Doc => (a.constraint ? [a.typearg, " is ", this.type(a.constraint)] : a.typearg)),
      ),
      ">",
    ];
  }

  // `: T, U` (keeping source parentheses), `: T...`, or nothing.
  rets(r: Type | undefined): Doc {
    const types = kids(r?.tuple);
    if (!types.length) return "";
    const last = types.length - 1;
    const docs = types.map((t, i): Doc => (r?.is_va && i === last ? [this.type(t), "..."] : this.type(t)));
    // Stays on one line, so a long signature breaks its parameters first; only a list too long for any line
    // (love's 16-number getMatrix) fills lines.
    const flat = join(", ", docs);
    const long = printDocToString(flat, { printWidth: Infinity, tabWidth: 4 }).formatted.length > LONG_RETS;
    const list = long ? indent(fill(docs.flatMap((d, i) => (i < docs.length - 1 ? [[d, ","], line] : [d])))) : flat;
    return [": ", this.tk(this.first(types[0]) - 1) === "(" ? ["(", list, ")"] : list];
  }

  // --- named declarations ---

  // A named type declaration: `type Name<T> = def` or `record Name<T> … end`.
  typeDecl(name: string, typedecl: Type, alias: boolean): Doc {
    let def = need(typedecl.def, "a type definition", typedecl);
    let typeargs: Doc = "";
    if (def.typename === "generic") {
      typeargs = this.typeargs(def.typeargs);
      def = need(def.t, "a generic type", def);
    }
    if (alias) {
      if (OPENERS.has(def.typename ?? "")) {
        const kw = this.opener(def);
        return ["type ", name, typeargs, " = ", this.compound(def, kw, this.keyword(kw))];
      }
      return ["type ", name, typeargs, " = ", this.type(def)];
    }
    const kw = this.opener(def);
    return this.compound(def, kw, [this.keyword(kw), " ", name, typeargs]);
  }

  // The `record` / `enum` / `interface` keyword token of a definition.
  opener(def: Type): number {
    let i = this.tokAt(def) ?? this.first(def);
    while (!this.opensBlock(i)) i++;
    return i;
  }

  // A record, interface or enum body after `head`.
  compound(def: Type, kw: number, head: Doc): Doc {
    const close = this.matchEnd(kw);
    if (def.typename === "enum") {
      const items: BlockItem[] = [];
      for (let i = kw + 1; i < close; i++) {
        if (this.token(i).kind === "string") items.push({ tok: i, build: () => this.keyword(i) });
      }
      return this.wrapBlock(head, items, close);
    }
    if (def.where || def.is_userdata) fail("`where` or `userdata` in a record", def);
    const items: BlockItem[] = [];
    const ifaces = kids(def.interface_list);
    let header = head;
    if (ifaces.length) {
      const isTok = this.first(ifaces[0]) - 1;
      const isDoc: Doc = ["is ", this.typeList(ifaces)];
      if (this.token(isTok).y > this.tokEnd(isTok - 1)) items.push({ tok: isTok, build: () => isDoc });
      else header = [head, " ", isDoc];
    }
    const field = (name: string, t: Type, meta: boolean) => {
      const start = this.fieldStart(name, t, meta);
      items.push({ tok: start, build: () => this.field(name, t, start) });
    };
    const entries = (order: Seq<string> | undefined, map: Record<string, Type> | undefined, meta: boolean) => {
      for (const name of kids(order)) {
        const t = need(map?.[name], `field ${name}`, def);
        if (t.typename === "poly") for (const p of kids(t.types)) field(name, p, meta);
        else field(name, t, meta);
      }
    };
    entries(def.field_order, def.fields, false);
    entries(def.meta_field_order, def.meta_fields, true);
    items.sort((a, b) => a.tok - b.tok);
    return this.wrapBlock(header, items, close);
  }

  // The first token of a record entry whose type is `t`.
  fieldStart(name: string, t: Type, meta: boolean): number {
    const i = this.first(t);
    if (t.typename === "typedecl") {
      // `type Name` or `record Name`, at or before the definition's first positioned token
      let j = i + 1;
      while (!(this.tk(j) === name && (this.tk(j - 1) === "type" || this.opensBlock(j - 1)))) j--;
      return j - 1;
    }
    let j = i - 1; // ":"
    while (this.tk(j) === "(") j--;
    if (this.tk(j) !== ":") fail("a record field", t);
    j = this.tk(j - 1) === "]" ? j - 3 : j - 1;
    if (meta && this.tk(j - 1) === "metamethod") j--;
    return j;
  }

  field(name: string, t: Type, start: number): Doc {
    if (t.typename === "typedecl") {
      const alias = this.tk(start) === "type";
      return this.typeDecl(name, t, alias);
    }
    const meta = this.tk(start) === "metamethod";
    const at = meta ? start + 1 : start;
    const key: Doc = this.tk(at) === "[" ? ["[", this.keyword(at + 1), "]"] : this.keyword(at);
    return [meta ? "metamethod " : "", key, ": ", this.type(t)];
  }
}
