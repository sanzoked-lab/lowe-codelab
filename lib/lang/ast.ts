/**
 * Lowe CodeLab — shared intermediate representation (IR)
 *
 * Every supported language is parsed into this single AST. Generators,
 * the interpreter, the logic visualizer and the flowchart builder all
 * consume this IR. This is the contract between the language engine,
 * the runtime and the UI — keep it stable.
 */

export type Language = 'pseudocode' | 'c' | 'cpp' | 'python';

export const LANGUAGE_LABELS: Record<Language, string> = {
  pseudocode: 'Pseudocode',
  c: 'C',
  cpp: 'C++',
  python: 'Python',
};

export type Severity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  line: number;
  column?: number;
  message: string;
  severity: Severity;
}

export type ValueType = 'number' | 'string' | 'bool' | 'array' | 'any';

export interface Program {
  language: Language;
  /** Top-level statements — executed as the main program. */
  body: Statement[];
  functions: FunctionDef[];
}

export interface Param {
  name: string;
  type: ValueType;
}

export interface FunctionDef {
  kind: 'function';
  name: string;
  params: Param[];
  returns: ValueType | null;
  body: Statement[];
  line: number;
}

/* ------------------------------------------------------------------ */
/* Expressions                                                        */
/* ------------------------------------------------------------------ */

export type BinaryOp =
  | '+'
  | '-'
  | '*'
  | '/'
  | '%'
  | '=='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | '&&'
  | '||';

export type UnaryOp = '-' | '!';

export type Expr =
  | { kind: 'number'; value: number; line: number }
  | { kind: 'string'; value: string; line: number }
  | { kind: 'bool'; value: boolean; line: number }
  | { kind: 'var'; name: string; line: number }
  | { kind: 'binary'; op: BinaryOp; left: Expr; right: Expr; line: number }
  | { kind: 'unary'; op: UnaryOp; operand: Expr; line: number }
  | { kind: 'call'; name: string; args: Expr[]; line: number }
  | { kind: 'index'; name: string; index: Expr; line: number }
  | { kind: 'array'; elements: Expr[]; line: number };

export type AssignOp = '=' | '+=' | '-=' | '*=' | '/=' | '%=';

export type AssignTarget =
  | { kind: 'variable'; name: string }
  | { kind: 'index'; name: string; index: Expr };

/* ------------------------------------------------------------------ */
/* Statements                                                         */
/* ------------------------------------------------------------------ */

export type Statement =
  | {
      kind: 'declare';
      name: string;
      varType: ValueType;
      init: Expr | null;
      line: number;
    }
  | {
      kind: 'assign';
      target: AssignTarget;
      op: AssignOp;
      value: Expr;
      line: number;
    }
  | {
      kind: 'input';
      name: string;
      prompt: string | null;
      /** `number` parses the typed value as a number; `string` keeps text. */
      inputType: ValueType;
      line: number;
    }
  | {
      kind: 'output';
      /** Multiple values are printed space-separated, like Python's print(a, b). */
      values: Expr[];
      line: number;
    }
  | {
      kind: 'if';
      branches: Array<{ condition: Expr; body: Statement[] }>;
      elseBody: Statement[] | null;
      line: number;
    }
  | {
      kind: 'while';
      condition: Expr;
      body: Statement[];
      line: number;
    }
  | {
      kind: 'forRange';
      variable: string;
      start: Expr;
      end: Expr;
      step: Expr | null;
      /** true for `TO` / `<=`, false for Python `range` / `<`. */
      inclusive: boolean;
      body: Statement[];
      line: number;
    }
  | {
      kind: 'forC';
      init: Statement | null;
      condition: Expr | null;
      update: Statement | null;
      body: Statement[];
      line: number;
    }
  | {
      kind: 'return';
      value: Expr | null;
      line: number;
    }
  | { kind: 'break'; line: number }
  | { kind: 'continue'; line: number }
  | { kind: 'expr'; expr: Expr; line: number };

/* ------------------------------------------------------------------ */
/* Parse / generate contracts                                         */
/* ------------------------------------------------------------------ */

export interface ParseResult {
  program: Program;
  diagnostics: Diagnostic[];
}

export interface GenerateResult {
  code: string;
  diagnostics: Diagnostic[];
}

export interface ConversionResult {
  ok: boolean;
  code: string;
  diagnostics: Diagnostic[];
  program: Program | null;
  sourceLanguage: Language;
  targetLanguage: Language;
}

export interface RepairConversionResult extends ConversionResult {
  sourceRepaired: boolean;
  repairEdits: number;
}

/* ------------------------------------------------------------------ */
/* Small helpers shared by parsers, generators and the runtime        */
/* ------------------------------------------------------------------ */

export function emptyProgram(language: Language): Program {
  return { language, body: [], functions: [] };
}

/** Deep-clone an AST node. Generators never mutate, but tests appreciate safety. */
export function cloneExpr(expr: Expr): Expr {
  switch (expr.kind) {
    case 'number':
    case 'string':
    case 'bool':
    case 'var':
      return { ...expr };
    case 'binary':
      return { ...expr, left: cloneExpr(expr.left), right: cloneExpr(expr.right) };
    case 'unary':
      return { ...expr, operand: cloneExpr(expr.operand) };
    case 'call':
      return { ...expr, args: expr.args.map(cloneExpr) };
    case 'index':
      return { ...expr, index: cloneExpr(expr.index) };
    case 'array':
      return { ...expr, elements: expr.elements.map(cloneExpr) };
  }
}

