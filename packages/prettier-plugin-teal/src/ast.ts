// The tree parse.lua prints, and the helpers that read it. The printer's modules (cursor.ts, layout.ts,
// type-printer.ts, expression-printer.ts, statement-printer.ts) all speak these types.

// tl's own AST is two bags of optional fields (its `Node` and `Type` records) rather than one record per kind, and
// parse.lua prints them as they are, so these interfaces mirror that: `kind` or `typename` says which fields are set.
// A Lua table with an array part prints that part under "@" (or as a JSON array when it has nothing else).

// A Lua sequence: a JSON array, or an object holding its array part under "@" (an empty table encodes as {}).
export type Seq<T> = T[] | { "@"?: T[] };

// Where a node starts and, for blocks and brackets, where its closing token ends (1-based lines and columns).
export interface Positioned {
  y?: number;
  x?: number;
  yend?: number;
  xend?: number;
}

export interface Token {
  tk: string;
  kind: string;
  x: number;
  y: number;
}

// A comment, attached to the token after it (`tok` is that token's index).
export interface Comment {
  text: string;
  x: number;
  y: number;
  tok: number;
}

export interface Operator {
  op: string;
  arity: number;
}

// `<T is Constraint>` in a type argument list.
export interface TypeArg extends Positioned {
  typearg: string;
  constraint?: Type;
}

// Statements, expressions, arguments, table items and the lists that hold them.
export interface Node extends Positioned {
  "@"?: Node[];
  kind?: string;
  tk?: string;
  // declarations and assignments
  vars?: Node;
  exps?: Node;
  decltuple?: Type;
  attribute?: string;
  // functions
  name?: Node;
  fn_owner?: Node;
  is_method?: boolean;
  args?: Node;
  rets?: Type;
  typeargs?: Seq<TypeArg>;
  is_self?: boolean;
  opt?: boolean;
  argtype?: Type;
  // control flow
  body?: Node;
  exp?: Node;
  if_blocks?: Seq<Node>;
  from?: Node;
  to?: Node;
  step?: Node;
  var?: Node;
  label?: string;
  // type statements: `value` is an expression, or a `newtype` node holding the declared type
  value?: Node;
  newtype?: Type;
  // operators
  op?: Operator;
  e1?: Node;
  e2?: Node;
  casttype?: Type;
  // table items
  key_parsed?: string;
  key?: Node;
  itemtype?: Type;
}

export interface Type extends Positioned {
  typename?: string;
  // nominal
  names?: string[];
  typevals?: Seq<Type>;
  // array, map, tupletable, union, poly
  elements?: Type;
  keys?: Type;
  values?: Type;
  types?: Seq<Type>;
  // function, generic, tuple
  args?: Type;
  rets?: Type;
  typeargs?: Seq<TypeArg>;
  t?: Type;
  tuple?: Seq<Type>;
  is_va?: boolean;
  // typedecl
  def?: Type;
  // record, interface, enum
  interface_list?: Seq<Type>;
  where?: unknown;
  is_userdata?: boolean;
  field_order?: Seq<string>;
  fields?: Record<string, Type>;
  meta_field_order?: Seq<string>;
  meta_fields?: Record<string, Type>;
}

export interface Program {
  source?: string;
  ast: Node;
  tokens: Token[];
  comments: Comment[];
  // Prettier's `printWidth`, so the printer can reflow a comment to the width the CLI actually prints at.
  printWidth?: number;
}

// The array part of a node (parse.lua puts a mixed table's array part under "@"; an empty table encodes as {}).
export const kids = <T>(v: Seq<T> | null | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : (v["@"] ?? []));

export const fail = (what: string, node?: Positioned): never => {
  throw new Error(`prettier-plugin-teal: cannot print ${what}${node?.y ? ` at line ${node.y}` : ""}`);
};

// A field the node's kind always has.
export const need = <T>(v: T | null | undefined, what: string, node: Positioned): T => v ?? fail(what, node);
