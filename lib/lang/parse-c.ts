/**
 * Lowe CodeLab — C and C++ parser.
 *
 * One recursive-descent parser handles both dialects; the dialect flag only
 * changes which constructs are considered native (`std::cout`, `string`, ...).
 * Preprocessor directives are stripped, `main` becomes `Program.body`, and
 * every other function definition becomes a `FunctionDef`.
 *
 * Unsupported C/C++ constructs are diagnosed with 1-based line numbers. The
 * parser never throws.
 */

import type {
  AssignOp,
  AssignTarget,
  Diagnostic,
  Expr,
  FunctionDef,
  Param,
  ParseResult,
  Program,
  Statement,
  ValueType,
} from './ast';
import { emptyProgram } from './ast';

export type CDialect = 'c' | 'cpp';

/* ------------------------------------------------------------------ */
/* Tokens                                                             */
/* ------------------------------------------------------------------ */

type CTokenKind = 'ident' | 'number' | 'string' | 'char' | 'op' | 'eof';

interface CToken {
  kind: CTokenKind;
  text: string;
  value?: number | string;
  line: number;
  column: number;
}

class CParseFailure {
  constructor(
    public readonly message: string,
    public readonly line: number,
  ) {}
}

const C_KEYWORDS = new Set([
  'if',
  'else',
  'while',
  'for',
  'do',
  'switch',
  'case',
  'default',
  'return',
  'break',
  'continue',
  'goto',
  'sizeof',
  'typedef',
  'struct',
  'union',
  'enum',
  'class',
  'namespace',
  'template',
  'using',
  'public',
  'private',
  'protected',
  'virtual',
  'override',
  'final',
  'new',
  'delete',
  'throw',
  'try',
  'catch',
  'this',
  'nullptr',
  'true',
  'false',
  'NULL',
  'static_cast',
  'dynamic_cast',
  'reinterpret_cast',
  'const_cast',
]);

const QUALIFIERS = new Set([
  'const',
  'static',
  'extern',
  'inline',
  'volatile',
  'register',
  'mutable',
  'constexpr',
  'consteval',
  'constinit',
  'thread_local',
  'typename',
]);

const BASE_TYPES = new Set([
  'void',
  'int',
  'char',
  'float',
  'double',
  'bool',
  'string',
  'std::string',
  'auto',
  'signed',
  'unsigned',
  'long',
  'short',
  'size_t',
  'ssize_t',
  'int8_t',
  'int16_t',
  'int32_t',
  'int64_t',
  'uint8_t',
  'uint16_t',
  'uint32_t',
  'uint64_t',
  'wchar_t',
  'char16_t',
  'char32_t',
  'FILE',
]);

const C_OPERATORS = [
  '<<=',
  '>>=',
  '...',
  '::',
  '->',
  '++',
  '--',
  '<<',
  '>>',
  '<=',
  '>=',
  '==',
  '!=',
  '&&',
  '||',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '&=',
  '|=',
  '^=',
  '##',
  '+',
  '-',
  '*',
  '/',
  '%',
  '=',
  '<',
  '>',
  '!',
  '~',
  '&',
  '|',
  '^',
  '?',
  ':',
  ';',
  ',',
  '.',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
];

function isCDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isCIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isCIdentPart(ch: string): boolean {
  return isCIdentStart(ch) || isCDigit(ch);
}

function decodeCString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\' || i + 1 >= raw.length) {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    switch (next) {
      case 'n':
        out += '\n';
        i += 1;
        break;
      case 't':
        out += '\t';
        i += 1;
        break;
      case 'r':
        out += '\r';
        i += 1;
        break;
      case 'a':
        out += '\x07';
        i += 1;
        break;
      case 'b':
        out += '\b';
        i += 1;
        break;
      case 'f':
        out += '\f';
        i += 1;
        break;
      case 'v':
        out += '\v';
        i += 1;
        break;
      case '0':
        out += '\0';
        i += 1;
        break;
      case '\\':
      case '"':
      case "'":
      case '?':
        out += next;
        i += 1;
        break;
      case 'x': {
        let hex = '';
        let j = i + 2;
        while (j < raw.length && /[0-9a-fA-F]/.test(raw[j])) {
          hex += raw[j];
          j += 1;
        }
        if (hex.length > 0) {
          out += String.fromCharCode(Number.parseInt(hex, 16));
          i = j - 1;
        } else {
          out += 'x';
          i += 1;
        }
        break;
      }
      default:
        out += next;
        i += 1;
        break;
    }
  }
  return out;
}

function lexC(source: string, diagnostics: Diagnostic[]): CToken[] {
  const tokens: CToken[] = [];
  let i = 0;
  let line = 1;
  let column = 1;
  let atLineStart = true;

  const push = (kind: CTokenKind, text: string, value?: number | string, tokenLine = line, tokenColumn = column): void => {
    tokens.push({ kind, text, value, line: tokenLine, column: tokenColumn });
  };

  while (i < source.length) {
    const ch = source[i];

    if (ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '\n') {
      i += 1;
      line += 1;
      column = 1;
      atLineStart = true;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\f' || ch === '\v') {
      i += 1;
      column += 1;
      continue;
    }

    // Preprocessor directives, including backslash continuations.
    if (ch === '#' && atLineStart) {
      while (i < source.length) {
        if (source[i] === '\n') {
          let last = i - 1;
          while (last >= 0 && (source[last] === ' ' || source[last] === '\t' || source[last] === '\r')) last -= 1;
          if (source[last] === '\\') {
            i += 1;
            line += 1;
            column = 1;
            continue;
          }
          break;
        }
        i += 1;
      }
      continue;
    }

    atLineStart = false;

    if (ch === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') {
        i += 1;
        column += 1;
      }
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      column += 2;
      while (i < source.length) {
        if (source[i] === '*' && source[i + 1] === '/') {
          i += 2;
          column += 2;
          break;
        }
        if (source[i] === '\n') {
          i += 1;
          line += 1;
          column = 1;
        } else {
          i += 1;
          column += 1;
        }
      }
      continue;
    }

    if (ch === '"') {
      const startLine = line;
      const startColumn = column;
      let raw = '';
      let closed = false;
      i += 1;
      column += 1;
      while (i < source.length && source[i] !== '\n') {
        if (source[i] === '\\' && i + 1 < source.length) {
          raw += source[i];
          raw += source[i + 1];
          i += 2;
          column += 2;
          continue;
        }
        if (source[i] === '"') {
          i += 1;
          column += 1;
          closed = true;
          break;
        }
        raw += source[i];
        i += 1;
        column += 1;
      }
      if (!closed) {
        diagnostics.push({ line: startLine, message: 'Unterminated string literal.', severity: 'error' });
      }
      const value = decodeCString(raw);
      tokens.push({ kind: 'string', text: value, value, line: startLine, column: startColumn });
      continue;
    }

    if (ch === "'") {
      const startLine = line;
      const startColumn = column;
      let raw = '';
      let closed = false;
      i += 1;
      column += 1;
      while (i < source.length && source[i] !== '\n') {
        if (source[i] === '\\' && i + 1 < source.length) {
          raw += source[i];
          raw += source[i + 1];
          i += 2;
          column += 2;
          continue;
        }
        if (source[i] === "'") {
          i += 1;
          column += 1;
          closed = true;
          break;
        }
        raw += source[i];
        i += 1;
        column += 1;
      }
      if (!closed) {
        diagnostics.push({ line: startLine, message: 'Unterminated character literal.', severity: 'error' });
      }
      const decoded = decodeCString(raw);
      if (decoded.length > 1) {
        diagnostics.push({ line: startLine, message: 'Multi-character literals are not supported.', severity: 'warning' });
      }
      const value = decoded.length > 0 ? decoded.charCodeAt(0) : 0;
      tokens.push({ kind: 'char', text: decoded, value, line: startLine, column: startColumn });
      continue;
    }

    if (isCDigit(ch) || (ch === '.' && isCDigit(source[i + 1] ?? ''))) {
      const startColumn = column;
      let raw = '';
      if (ch === '0' && (source[i + 1] === 'x' || source[i + 1] === 'X')) {
        raw = source.slice(i, i + 2);
        i += 2;
        while (i < source.length && /[0-9a-fA-F]/.test(source[i])) {
          raw += source[i];
          i += 1;
        }
        const value = Number.parseInt(raw, 16);
        push('number', raw, Number.isFinite(value) ? value : 0, line, startColumn);
      } else if (ch === '0' && (source[i + 1] === 'b' || source[i + 1] === 'B')) {
        raw = source.slice(i, i + 2);
        i += 2;
        while (i < source.length && /[01]/.test(source[i])) {
          raw += source[i];
          i += 1;
        }
        const value = Number.parseInt(raw.slice(2), 2);
        push('number', raw, Number.isFinite(value) ? value : 0, line, startColumn);
      } else {
        while (i < source.length && (isCDigit(source[i]) || source[i] === '.')) {
          raw += source[i];
          i += 1;
        }
        if (source[i] === 'e' || source[i] === 'E') {
          let exp = source[i];
          i += 1;
          if (source[i] === '+' || source[i] === '-') {
            exp += source[i];
            i += 1;
          }
          while (i < source.length && isCDigit(source[i])) {
            exp += source[i];
            i += 1;
          }
          raw += exp;
        }
        while (i < source.length && /[uUlLfF]/.test(source[i])) i += 1;
        const value = Number(raw);
        push('number', raw, Number.isFinite(value) ? value : 0, line, startColumn);
      }
      column += i - (startColumn - 1);
      continue;
    }

    if (isCIdentStart(ch)) {
      const startColumn = column;
      let text = '';
      while (i < source.length && isCIdentPart(source[i])) {
        text += source[i];
        i += 1;
        column += 1;
      }
      while (source.startsWith('::', i) && isCIdentStart(source[i + 2] ?? '')) {
        text += '::';
        i += 2;
        column += 2;
        while (i < source.length && isCIdentPart(source[i])) {
          text += source[i];
          i += 1;
          column += 1;
        }
      }
      push('ident', text, undefined, line, startColumn);
      continue;
    }

    let matched = '';
    for (const op of C_OPERATORS) {
      if (source.startsWith(op, i)) {
        matched = op;
        break;
      }
    }
    if (matched) {
      push('op', matched);
      i += matched.length;
      column += matched.length;
      continue;
    }

    diagnostics.push({ line, column, message: `Unexpected character '${ch}'.`, severity: 'error' });
    i += 1;
    column += 1;
  }

  tokens.push({ kind: 'eof', text: '', line, column });
  return tokens;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

interface ParsedType {
  type: ValueType;
  raw: string;
  isVoid: boolean;
  pointerDepth: number;
}

function mapBaseType(raw: string): ValueType {
  if (raw === 'void') return 'any';
  if (raw === 'auto') return 'any';
  if (raw.includes('string')) return 'string';
  if (raw.includes('bool')) return 'bool';
  return 'number';
}

function buildConcat(parts: Expr[], line: number): Expr {
  const flattened: Expr[] = [];
  for (const part of parts) {
    if (part.kind === 'string' && part.value.length === 0) continue;
    const last = flattened[flattened.length - 1];
    if (part.kind === 'string' && last?.kind === 'string') {
      flattened[flattened.length - 1] = { kind: 'string', value: last.value + part.value, line };
    } else {
      flattened.push(part);
    }
  }
  if (flattened.length === 0) return { kind: 'string', value: '', line };
  if (flattened.length === 1) return flattened[0];
  let expr: Expr = flattened[0];
  for (let i = 1; i < flattened.length; i += 1) {
    expr = { kind: 'binary', op: '+', left: expr, right: flattened[i], line };
  }
  return expr;
}

function exprToTarget(expr: Expr): AssignTarget | null {
  if (expr.kind === 'var') return { kind: 'variable', name: expr.name };
  if (expr.kind === 'index') return { kind: 'index', name: expr.name, index: expr.index };
  return null;
}

/* ------------------------------------------------------------------ */
/* Parser                                                             */
/* ------------------------------------------------------------------ */

class CParser {
  private readonly tokens: CToken[];
  private pos = 0;
  private readonly diagnostics: Diagnostic[] = [];
  private readonly body: Statement[] = [];
  private readonly functions: FunctionDef[] = [];
  private readonly symbols = new Map<string, ValueType>();
  /** Set while parsing `cout << a << b` operands so `<<` is not eaten as a shift. */
  private stopShift = false;

  constructor(
    source: string,
    private readonly dialect: CDialect,
  ) {
    this.tokens = lexC(source, this.diagnostics);
  }

  parse(): ParseResult {
    if (this.tokens.length <= 1) {
      this.diagnostics.push({ line: 1, message: 'Source is empty.', severity: 'info' });
      return { program: emptyProgram(this.dialect), diagnostics: this.diagnostics };
    }

    let guard = 0;
    while (!this.eof()) {
      if (++guard > 200000) {
        this.diagnostics.push({ line: this.peek().line, message: 'Parser stopped while recovering.', severity: 'error' });
        break;
      }
      if (this.isOp(';')) {
        this.advance();
        continue;
      }
      const before = this.pos;
      this.guard(() => this.parseTopLevelItem());
      if (this.pos === before) this.advance();
    }

    const program: Program = { language: this.dialect, body: this.body, functions: this.functions };
    return { program, diagnostics: this.diagnostics };
  }

  /* ---------------------------------------------------------------- */
  /* Token helpers                                                    */
  /* ---------------------------------------------------------------- */

  private peek(offset = 0): CToken {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private advance(): CToken {
    const token = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos += 1;
    return token;
  }

  private eof(): boolean {
    return this.peek().kind === 'eof';
  }

  private isOp(op: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token.kind === 'op' && token.text === op;
  }

  private matchOp(op: string): boolean {
    if (!this.isOp(op)) return false;
    this.advance();
    return true;
  }

  private isWord(word: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token.kind === 'ident' && token.text === word;
  }

  private matchWord(word: string): boolean {
    if (!this.isWord(word)) return false;
    this.advance();
    return true;
  }

  private error(message: string, line = this.peek().line): void {
    this.diagnostics.push({ line, message, severity: 'error' });
  }

  private warn(message: string, line = this.peek().line): void {
    this.diagnostics.push({ line, message, severity: 'warning' });
  }

  private guard(fn: () => void): void {
    try {
      fn();
    } catch (error) {
      if (error instanceof CParseFailure) {
        this.error(error.message, error.line);
      } else if (error instanceof Error) {
        this.error(`Internal parse error: ${error.message}`, this.peek().line);
      } else {
        this.error('Internal parse error.', this.peek().line);
      }
      this.syncStatement();
    }
  }

  private syncStatement(): void {
    let depth = 0;
    while (!this.eof()) {
      if (this.isOp('{')) {
        depth += 1;
        this.advance();
        continue;
      }
      if (this.isOp('}')) {
        if (depth === 0) return;
        depth -= 1;
        this.advance();
        continue;
      }
      if (depth === 0 && this.isOp(';')) {
        this.advance();
        return;
      }
      this.advance();
    }
  }

  private isTypeStart(token: CToken): boolean {
    return token.kind === 'ident' && (BASE_TYPES.has(token.text) || QUALIFIERS.has(token.text));
  }

  private parseType(): ParsedType | null {
    const start = this.pos;
    while (this.peek().kind === 'ident' && QUALIFIERS.has(this.peek().text)) this.advance();

    let raw = '';
    let sawBase = false;
    while (this.peek().kind === 'ident') {
      const text = this.peek().text;
      if (BASE_TYPES.has(text)) {
        raw += (raw.length > 0 ? ' ' : '') + text;
        sawBase = true;
        this.advance();
        continue;
      }
      if (QUALIFIERS.has(text)) {
        this.advance();
        continue;
      }
      break;
    }

    if (!sawBase) {
      this.pos = start;
      return null;
    }

    let pointerDepth = 0;
    while (this.isOp('*') || this.isOp('&')) {
      pointerDepth += 1;
      this.advance();
    }

    while (this.peek().kind === 'ident' && QUALIFIERS.has(this.peek().text)) this.advance();

    let type = mapBaseType(raw);
    if (pointerDepth > 0) {
      if (raw.includes('char')) type = 'string';
      else type = 'any';
    }
    return { type, raw, isVoid: raw.trim() === 'void', pointerDepth };
  }

  /* ---------------------------------------------------------------- */
  /* Top level                                                        */
  /* ---------------------------------------------------------------- */

  private parseTopLevelItem(): void {
    const token = this.peek();

    if (token.kind === 'ident') {
      switch (token.text) {
        case 'using': {
          const start = this.advance();
          while (!this.eof() && !this.isOp(';')) this.advance();
          this.matchOp(';');
          if (this.dialect === 'c') {
            this.warn('"using" is a C++ construct; it was ignored in this C source.', start.line);
          }
          return;
        }
        case 'namespace': {
          this.error('Namespaces are not supported.', token.line);
          this.skipConstruct();
          return;
        }
        case 'typedef': {
          this.error('typedef declarations are not supported.', token.line);
          this.skipToSemicolon();
          return;
        }
        case 'struct':
        case 'union':
        case 'enum':
        case 'class': {
          this.error(`${token.text} declarations are not supported.`, token.line);
          this.skipConstruct();
          return;
        }
        case 'template': {
          this.error('Templates are not supported.', token.line);
          this.skipConstruct();
          return;
        }
        case 'extern': {
          if (this.peek(1).kind === 'string') {
            this.error('extern "C" blocks are not supported.', token.line);
            this.skipConstruct();
          } else {
            this.parseDeclarationItem();
          }
          return;
        }
        case 'static_assert': {
          this.error('static_assert is not supported.', token.line);
          this.skipToSemicolon();
          return;
        }
        default:
          break;
      }
    }

    if (!this.isTypeStart(token)) {
      this.error(`Unexpected token "${token.text}" at the top level.`, token.line);
      this.syncStatement();
      return;
    }

    const start = this.pos;
    const type = this.parseType();
    if (!type) {
      this.pos = start;
      this.error('Could not parse a declaration.', token.line);
      this.syncStatement();
      return;
    }

    if (this.peek().kind !== 'ident') {
      this.pos = start;
      this.error('Expected a function or variable name.', token.line);
      this.syncStatement();
      return;
    }

    const nameToken = this.peek();
    if (!(this.peek(1).kind === 'op' && this.peek(1).text === '(')) {
      this.pos = start;
      this.parseDeclarationItem();
      this.warn('Global declarations are treated as part of the main program.', nameToken.line);
      return;
    }

    this.advance(); // name
    this.parseFunction(nameToken.text, type, nameToken.line);
  }

  private parseDeclarationItem(): void {
    const declarations = this.parseDeclaration(true);
    this.body.push(...declarations);
  }

  private parseFunction(name: string, returnType: ParsedType, line: number): void {
    const params = this.parseParameterList();
    // Skip trailing qualifiers such as const / noexcept / override.
    while (!this.eof() && !this.isOp('{') && !this.isOp(';') && !this.isOp('}')) {
      this.advance();
    }

    if (this.matchOp(';')) return; // prototype

    if (!this.matchOp('{')) {
      this.error(`Expected "{" for function "${name}".`, line);
      this.syncStatement();
      return;
    }

    const savedSymbols = new Map(this.symbols);
    for (const param of params) this.symbols.set(param.name, param.type);

    const body = this.parseBlockRest();
    const inferred = returnType.isVoid ? null : returnType.type === 'any' ? this.inferReturn(body) : returnType.type;

    this.symbols.clear();
    for (const [key, value] of savedSymbols) this.symbols.set(key, value);

    if (name === 'main') {
      this.body.push(...body);
    } else {
      this.functions.push({ kind: 'function', name, params, returns: inferred, body, line });
    }
  }

  private parseParameterList(): Param[] {
    const params: Param[] = [];
    if (!this.matchOp('(')) {
      this.error('Expected "(" before the parameter list.', this.peek().line);
      return params;
    }
    if (this.matchOp(')')) return params;

    if (this.isWord('void') && this.peek(1).kind === 'op' && this.peek(1).text === ')') {
      this.advance();
      this.matchOp(')');
      return params;
    }

    let index = 0;
    for (;;) {
      if (this.isOp('...')) {
        this.error('Variadic functions are not supported.', this.peek().line);
        this.advance();
        break;
      }
      const type = this.parseType();
      if (!type) {
        this.error('Expected a parameter type.', this.peek().line);
        this.syncToParameterEnd();
        break;
      }

      let name = '';
      if (this.peek().kind === 'ident' && !QUALIFIERS.has(this.peek().text)) {
        name = this.advance().text;
      }

      let arraySuffix = false;
      while (this.isOp('[')) {
        arraySuffix = true;
        this.skipBalanced('[', ']');
      }

      let paramType: ValueType = type.type;
      if (arraySuffix) {
        paramType = type.raw.includes('char') && type.pointerDepth === 0 ? 'string' : 'array';
      }

      if (!name) {
        name = `arg${index}`;
        this.warn(`Unnamed function parameter was given the name "${name}".`, this.peek().line);
      }
      index += 1;

      if (this.isOp('=')) {
        this.warn(`Default value for parameter "${name}" is ignored.`, this.peek().line);
        this.advance();
        this.skipToParameterEnd();
      }

      params.push({ name, type: paramType });

      if (this.matchOp(',')) continue;
      break;
    }

    if (!this.matchOp(')')) {
      this.error('Expected ")" after the parameter list.', this.peek().line);
    }
    return params;
  }

  private syncToParameterEnd(): void {
    let depth = 0;
    while (!this.eof()) {
      if (this.isOp('(') || this.isOp('[')) depth += 1;
      else if (this.isOp(')') || this.isOp(']')) {
        if (depth === 0) return;
        depth -= 1;
      } else if (this.isOp(',') && depth === 0) return;
      else if (this.isOp('{') || this.isOp(';')) return;
      this.advance();
    }
  }

  private skipToParameterEnd(): void {
    let depth = 0;
    while (!this.eof()) {
      if (this.isOp('(') || this.isOp('[')) depth += 1;
      else if (this.isOp(')') || this.isOp(']')) {
        if (depth === 0) return;
        depth -= 1;
      } else if (this.isOp(',') && depth === 0) return;
      this.advance();
    }
  }

  private inferReturn(body: Statement[]): ValueType | null {
    const found: ValueType[] = [];
    const visitExpr = (expr: Expr): ValueType => {
      switch (expr.kind) {
        case 'string':
          return 'string';
        case 'bool':
          return 'bool';
        case 'array':
          return 'array';
        case 'number':
          return 'number';
        case 'binary':
          if (
            expr.op === '==' ||
            expr.op === '!=' ||
            expr.op === '<' ||
            expr.op === '<=' ||
            expr.op === '>' ||
            expr.op === '>=' ||
            expr.op === '&&' ||
            expr.op === '||'
          ) {
            return 'bool';
          }
          if (expr.op === '+' && (visitExpr(expr.left) === 'string' || visitExpr(expr.right) === 'string')) return 'string';
          return 'number';
        case 'unary':
          return expr.op === '!' ? 'bool' : 'number';
        case 'call':
          return expr.name === 'str' || expr.name === 'chr' ? 'string' : 'number';
        default:
          return 'number';
      }
    };
    const visit = (statements: Statement[]): void => {
      for (const statement of statements) {
        if (statement.kind === 'return' && statement.value) {
          const type = visitExpr(statement.value);
          if (type !== 'any') found.push(type);
        } else if (statement.kind === 'if') {
          for (const branch of statement.branches) visit(branch.body);
          if (statement.elseBody) visit(statement.elseBody);
        } else if (statement.kind === 'while' || statement.kind === 'forRange' || statement.kind === 'forC') {
          visit(statement.body);
        }
      }
    };
    visit(body);
    if (found.includes('string')) return 'string';
    if (found.includes('bool')) return 'bool';
    if (found.includes('array')) return 'array';
    if (found.includes('number')) return 'number';
    return null;
  }

  private skipToSemicolon(): void {
    let depth = 0;
    while (!this.eof()) {
      if (this.isOp('{')) depth += 1;
      else if (this.isOp('}')) {
        if (depth === 0) return;
        depth -= 1;
      } else if (this.isOp(';') && depth === 0) {
        this.advance();
        return;
      }
      this.advance();
    }
  }

  private skipConstruct(): void {
    let sawBrace = false;
    while (!this.eof()) {
      if (this.isOp('{')) {
        sawBrace = true;
        this.skipBalanced('{', '}');
        break;
      }
      if (this.isOp(';')) {
        this.advance();
        break;
      }
      this.advance();
    }
    if (sawBrace) this.matchOp(';');
  }

  private skipBalanced(open: string, close: string): void {
    if (!this.isOp(open)) return;
    let depth = 0;
    while (!this.eof()) {
      if (this.isOp(open)) depth += 1;
      else if (this.isOp(close)) {
        depth -= 1;
        if (depth === 0) {
          this.advance();
          return;
        }
      }
      this.advance();
    }
  }

  /* ---------------------------------------------------------------- */
  /* Declarations                                                     */
  /* ---------------------------------------------------------------- */

  private parseDeclaration(consumeSemicolon: boolean): Statement[] {
    const statements: Statement[] = [];
    const start = this.peek();
    const base = this.parseType();
    if (!base) {
      throw new CParseFailure('Expected a type name.', start.line);
    }

    for (let declaratorIndex = 0; ; declaratorIndex += 1) {
      let pointerDepth = declaratorIndex === 0 ? base.pointerDepth : 0;
      while (this.isOp('*') || this.isOp('&')) {
        pointerDepth += 1;
        this.advance();
      }

      const nameToken = this.peek();
      if (nameToken.kind !== 'ident') {
        this.error('Expected a variable or function name in the declaration.', nameToken.line);
        this.syncStatement();
        return statements;
      }
      this.advance();
      const name = nameToken.text;

      let arraySuffix = false;
      let arraySize: number | null = null;
      while (this.isOp('[')) {
        arraySuffix = true;
        this.advance();
        if (this.matchOp(']')) {
          arraySize = null;
        } else {
          const sizeExpr = this.parseExpression();
          if (sizeExpr.kind === 'number' && Number.isInteger(sizeExpr.value) && sizeExpr.value >= 0 && sizeExpr.value <= 100000) {
            arraySize = sizeExpr.value;
          } else {
            this.warn('Only constant array bounds are supported; assuming 100 elements.', sizeExpr.line);
          }
          if (!this.matchOp(']')) {
            this.error('Expected "]" after the array bound.', this.peek().line);
            this.skipBalanced('[', ']');
          }
        }
      }

      let init: Expr | null = null;
      if (this.matchOp('=')) {
        if (this.isOp('{')) {
          init = this.parseInitializerList();
        } else {
          init = this.parseExpression();
        }
      }

      let varType: ValueType;
      if (arraySuffix && base.raw.includes('char') && pointerDepth === 0 && (init === null || init.kind === 'string')) {
        varType = 'string';
        if (init !== null && init.kind !== 'string') {
          this.warn('Character-array initialisers other than string literals are not supported.', nameToken.line);
          init = null;
        }
      } else if (arraySuffix) {
        varType = 'array';
        if (init === null) {
          const size = arraySize ?? 0;
          if (size > 0) {
            init = {
              kind: 'array',
              elements: Array.from({ length: Math.min(size, 100000) }, () => ({ kind: 'number', value: 0, line: nameToken.line })),
              line: nameToken.line,
            };
          } else {
            this.error(
              `Array "${name}" has no size or initialiser; generation will assume 100 elements.`,
              nameToken.line,
            );
          }
        } else if (init.kind !== 'array') {
          this.warn(`Array "${name}" has a non-list initialiser.`, nameToken.line);
          init = { kind: 'array', elements: [init], line: nameToken.line };
        }
      } else if (base.raw.includes('char') && pointerDepth > 0) {
        varType = 'string';
      } else {
        varType = base.type;
        if (varType === 'any' && init) {
          varType = init.kind === 'string' ? 'string' : init.kind === 'bool' ? 'bool' : init.kind === 'array' ? 'array' : 'number';
        }
        if (varType === 'any') varType = 'number';
      }

      this.symbols.set(name, varType);
      statements.push({ kind: 'declare', name, varType, init, line: nameToken.line });

      if (this.matchOp(',')) continue;
      break;
    }

    if (consumeSemicolon && !this.matchOp(';')) {
      this.error('Expected ";" after the declaration.', this.peek().line);
      this.syncStatement();
    }
    return statements;
  }

  private parseInitializerList(): Expr {
    const line = this.peek().line;
    this.matchOp('{');
    const elements: Expr[] = [];
    if (!this.isOp('}')) {
      for (;;) {
        if (this.isOp('{')) {
          this.error('Nested initialiser lists are not supported.', this.peek().line);
          this.skipBalanced('{', '}');
        } else {
          elements.push(this.parseExpression());
        }
        if (!this.matchOp(',')) break;
        if (this.isOp('}')) break;
      }
    }
    if (!this.matchOp('}')) {
      this.error('Expected "}" after the initialiser list.', this.peek().line);
      this.syncStatement();
    }
    return { kind: 'array', elements, line };
  }

  /* ---------------------------------------------------------------- */
  /* Statements                                                       */
  /* ---------------------------------------------------------------- */

  private parseBlockRest(): Statement[] {
    const statements: Statement[] = [];
    let guard = 0;
    while (!this.eof() && !this.isOp('}')) {
      if (++guard > 100000) {
        this.error('Stopped parsing a block that did not make progress.', this.peek().line);
        break;
      }
      if (this.isOp(';')) {
        this.advance();
        continue;
      }
      const before = this.pos;
      this.guard(() => {
        const parsed = this.parseStatement();
        statements.push(...parsed);
      });
      if (this.pos === before) this.advance();
    }
    if (!this.matchOp('}')) {
      this.error('Missing "}" for this block.', this.peek().line);
    }
    return statements;
  }

  private parseBody(): Statement[] {
    if (this.matchOp('{')) return this.parseBlockRest();
    if (this.matchOp(';')) return [];
    return this.parseStatement();
  }

  private parseStatement(): Statement[] {
    const token = this.peek();

    if (token.kind === 'ident') {
      switch (token.text) {
        case 'if':
          return this.parseIf();
        case 'else':
          this.error('Unexpected ELSE without a matching IF.', token.line);
          this.advance();
          this.parseBody();
          return [];
        case 'while':
          return this.parseWhile();
        case 'for':
          return this.parseFor();
        case 'do':
          return this.parseDo();
        case 'switch':
          this.error('switch statements are not supported.', token.line);
          this.skipStatementBlock();
          return [];
        case 'case':
        case 'default':
          this.error('case/default labels are not supported.', token.line);
          this.skipToSemicolon();
          return [];
        case 'return':
          return this.parseReturn();
        case 'break':
          this.advance();
          this.matchOp(';');
          return [{ kind: 'break', line: token.line }];
        case 'continue':
          this.advance();
          this.matchOp(';');
          return [{ kind: 'continue', line: token.line }];
        case 'goto':
          this.error('goto is not supported.', token.line);
          this.skipToSemicolon();
          return [];
        case 'using':
          if (this.dialect === 'cpp') {
            this.skipToSemicolon();
            return [];
          }
          break;
        case 'typedef':
        case 'struct':
        case 'union':
        case 'enum':
        case 'class':
        case 'namespace':
        case 'template':
          this.error(`${token.text} declarations inside functions are not supported.`, token.line);
          this.skipConstruct();
          return [];
        case 'try':
        case 'catch':
        case 'throw':
        case 'new':
        case 'delete':
          this.error(`"${token.text}" is not supported.`, token.line);
          this.skipToSemicolon();
          return [];
        case 'printf':
        case 'std::printf':
          return this.parsePrintf();
        case 'scanf':
        case 'std::scanf':
          return this.parseScanf();
        case 'cout':
        case 'std::cout':
          if (this.peek(1).kind === 'op' && this.peek(1).text === '<<') return this.parseCout();
          break;
        case 'cin':
        case 'std::cin':
          if (this.peek(1).kind === 'op' && this.peek(1).text === '>>') return this.parseCin();
          break;
        case 'puts':
        case 'std::puts':
          return this.parsePuts();
        case 'putchar':
          return this.parsePutchar();
        case 'std::cerr':
        case 'cerr':
          this.error('std::cerr is not supported as a program output.', token.line);
          this.skipToSemicolon();
          return [];
        default:
          break;
      }

      if (this.isTypeStart(token)) {
        return this.parseDeclaration(true);
      }
    }

    // Prefix increment/decrement as a statement.
    if ((this.isOp('++') || this.isOp('--')) && this.peek(1).kind === 'ident') {
      const opToken = this.advance();
      const nameToken = this.peek();
      let target: AssignTarget = { kind: 'variable', name: nameToken.text };
      this.advance();
      if (this.matchOp('[')) {
        const index = this.parseExpression();
        if (!this.matchOp(']')) this.error('Expected "]".', this.peek().line);
        target = { kind: 'index', name: nameToken.text, index };
      }
      this.matchOp(';');
      return [
        {
          kind: 'assign',
          target,
          op: opToken.text === '++' ? '+=' : '-=',
          value: { kind: 'number', value: 1, line: opToken.line },
          line: opToken.line,
        },
      ];
    }

    // Postfix increment/decrement as a statement (also array elements).
    if (token.kind === 'ident') {
      const inc = this.lookaheadPostfixInc();
      if (inc !== null) {
        const nameToken = this.advance();
        let target: AssignTarget = { kind: 'variable', name: nameToken.text };
        if (this.matchOp('[')) {
          const index = this.parseExpression();
          if (!this.matchOp(']')) this.error('Expected "]".', this.peek().line);
          target = { kind: 'index', name: nameToken.text, index };
        }
        const opToken = this.advance(); // ++ or --
        this.matchOp(';');
        return [
          {
            kind: 'assign',
            target,
            op: opToken.text === '++' ? '+=' : '-=',
            value: { kind: 'number', value: 1, line: opToken.line },
            line: opToken.line,
          },
        ];
      }
    }

    return this.parseExpressionStatement(true);
  }

  private lookaheadPostfixInc(): '++' | '--' | null {
    let i = this.pos;
    if (this.tokens[i]?.kind !== 'ident') return null;
    i += 1;
    if (this.tokens[i]?.kind === 'op' && this.tokens[i].text === '[') {
      let depth = 0;
      for (; i < this.tokens.length; i += 1) {
        const token = this.tokens[i];
        if (token.kind !== 'op') continue;
        if (token.text === '[') depth += 1;
        else if (token.text === ']') {
          depth -= 1;
          if (depth === 0) {
            i += 1;
            break;
          }
        }
      }
    }
    const next = this.tokens[i];
    if (next?.kind === 'op' && (next.text === '++' || next.text === '--')) return next.text;
    return null;
  }

  private parseExpressionStatement(consumeSemicolon: boolean): Statement[] {
    const start = this.peek();

    // Prefix increment/decrement (`++i`, `--i`) — used by for-loop updates.
    if ((this.isOp('++') || this.isOp('--')) && this.peek(1).kind === 'ident') {
      const opToken = this.advance();
      const nameToken = this.advance();
      let target: AssignTarget = { kind: 'variable', name: nameToken.text };
      if (this.matchOp('[')) {
        const index = this.parseExpression();
        if (!this.matchOp(']')) this.error('Expected "]".', this.peek().line);
        target = { kind: 'index', name: nameToken.text, index };
      }
      if (consumeSemicolon) this.matchOp(';');
      return [
        {
          kind: 'assign',
          target,
          op: opToken.text === '++' ? '+=' : '-=',
          value: { kind: 'number', value: 1, line: opToken.line },
          line: opToken.line,
        },
      ];
    }

    // Postfix increment/decrement (`i++`, `a[i]--`) — used by for-loop updates.
    if (this.lookaheadPostfixInc() !== null) {
      const nameToken = this.advance();
      let target: AssignTarget = { kind: 'variable', name: nameToken.text };
      if (this.matchOp('[')) {
        const index = this.parseExpression();
        if (!this.matchOp(']')) this.error('Expected "]".', this.peek().line);
        target = { kind: 'index', name: nameToken.text, index };
      }
      const opToken = this.advance();
      if (consumeSemicolon) this.matchOp(';');
      return [
        {
          kind: 'assign',
          target,
          op: opToken.text === '++' ? '+=' : '-=',
          value: { kind: 'number', value: 1, line: opToken.line },
          line: opToken.line,
        },
      ];
    }

    const left = this.parseExpression();
    const token = this.peek();

    if (token.kind === 'op' && (token.text === '=' || token.text === '+=' || token.text === '-=' || token.text === '*=' || token.text === '/=' || token.text === '%=')) {
      this.advance();
      const target = exprToTarget(left);
      if (!target) {
        this.error('The left side of the assignment is not assignable.', token.line);
      }
      const value = this.parseExpression();
      if (this.isOp('=')) {
        this.error('Chained assignment is not supported.', this.peek().line);
      }
      if (consumeSemicolon && !this.matchOp(';')) {
        this.error('Expected ";" after the assignment.', this.peek().line);
        this.syncStatement();
      }
      if (!target) return [];
      const op: AssignOp =
        token.text === '=' ? '=' : (token.text as '+=' | '-=' | '*=' | '/=' | '%=');
      return [{ kind: 'assign', target, op, value, line: start.line }];
    }

    if (consumeSemicolon && !this.matchOp(';')) {
      this.error('Expected ";" after the expression.', this.peek().line);
      this.syncStatement();
    }
    return [{ kind: 'expr', expr: left, line: start.line }];
  }

  private parseIf(): Statement[] {
    const start = this.advance(); // if
    if (!this.matchOp('(')) this.error('Expected "(" after IF.', start.line);
    const condition = this.parseExpression();
    if (!this.matchOp(')')) this.error('Expected ")" after the IF condition.', this.peek().line);
    const body = this.parseBody();

    const branches: Array<{ condition: Expr; body: Statement[] }> = [{ condition, body }];
    let elseBody: Statement[] | null = null;

    while (this.isWord('else')) {
      this.advance();
      if (this.isWord('if')) {
        this.advance();
        if (!this.matchOp('(')) this.error('Expected "(" after ELSE IF.', this.peek().line);
        const branchCondition = this.parseExpression();
        if (!this.matchOp(')')) this.error('Expected ")" after the ELSE IF condition.', this.peek().line);
        branches.push({ condition: branchCondition, body: this.parseBody() });
        continue;
      }
      elseBody = this.parseBody();
      break;
    }

    return [{ kind: 'if', branches, elseBody, line: start.line }];
  }

  private parseWhile(): Statement[] {
    const start = this.advance(); // while
    if (!this.matchOp('(')) this.error('Expected "(" after WHILE.', start.line);
    const condition = this.parseExpression();
    if (!this.matchOp(')')) this.error('Expected ")" after the WHILE condition.', this.peek().line);
    const body = this.parseBody();
    return [{ kind: 'while', condition, body, line: start.line }];
  }

  private parseFor(): Statement[] {
    const start = this.advance(); // for
    if (!this.matchOp('(')) this.error('Expected "(" after FOR.', start.line);

    let init: Statement | null = null;
    if (!this.isOp(';')) {
      if (this.isTypeStart(this.peek())) {
        const declarations = this.parseDeclaration(false);
        init = declarations[0] ?? null;
        if (declarations.length > 1) {
          this.warn('Only the first declaration in a for-loop initialiser is kept.', start.line);
        }
      } else {
        const statements = this.parseExpressionStatement(false);
        init = statements[0] ?? null;
      }
    }
    if (!this.matchOp(';')) {
      this.error('Expected ";" after the FOR initialiser.', this.peek().line);
      this.syncStatement();
      return [];
    }

    let condition: Expr | null = null;
    if (!this.isOp(';')) condition = this.parseExpression();
    if (!this.matchOp(';')) {
      this.error('Expected ";" after the FOR condition.', this.peek().line);
      this.syncStatement();
      return [];
    }

    let update: Statement | null = null;
    if (!this.isOp(')')) {
      const statements = this.parseExpressionStatement(false);
      update = statements[0] ?? null;
    }
    if (!this.matchOp(')')) {
      this.error('Expected ")" after the FOR header.', this.peek().line);
      this.syncStatement();
      return [];
    }

    const body = this.parseBody();
    return [{ kind: 'forC', init, condition, update, body, line: start.line }];
  }

  private parseDo(): Statement[] {
    const start = this.advance(); // do
    this.error('do/while loops are not supported; the body was skipped.', start.line);
    this.parseBody();
    if (this.matchWord('while')) {
      if (this.matchOp('(')) {
        try {
          this.parseExpression();
        } catch {
          // already diagnosed above
        }
        this.matchOp(')');
      }
    }
    this.matchOp(';');
    return [];
  }

  private parseReturn(): Statement[] {
    const start = this.advance(); // return
    if (this.isOp(';')) {
      this.advance();
      return [{ kind: 'return', value: null, line: start.line }];
    }
    const value = this.parseExpression();
    if (!this.matchOp(';')) {
      this.error('Expected ";" after RETURN.', this.peek().line);
      this.syncStatement();
    }
    return [{ kind: 'return', value, line: start.line }];
  }

  private skipStatementBlock(): void {
    while (!this.eof() && !this.isOp('{') && !this.isOp(';')) this.advance();
    if (this.isOp('{')) this.skipBalanced('{', '}');
    else this.matchOp(';');
  }

  /* ---------------------------------------------------------------- */
  /* printf / scanf / cout / cin                                      */
  /* ---------------------------------------------------------------- */

  private readFormatString(callName: string): string | null {
    this.matchOp('(');
    let format = '';
    let sawString = false;
    while (this.peek().kind === 'string') {
      sawString = true;
      format += String(this.peek().value ?? '');
      this.advance();
    }
    if (!sawString) {
      this.error(`${callName} requires a string literal format argument.`, this.peek().line);
      this.skipCallRemainder();
      return null;
    }
    return format;
  }

  private skipCallRemainder(): void {
    let depth = 0;
    while (!this.eof()) {
      if (this.isOp('(')) depth += 1;
      else if (this.isOp(')')) {
        if (depth === 0) {
          this.advance();
          break;
        }
        depth -= 1;
      } else if (this.isOp(';') && depth === 0) break;
      this.advance();
    }
    this.matchOp(';');
  }

  private parsePrintf(): Statement[] {
    const start = this.advance(); // printf
    const format = this.readFormatString('printf');
    if (format === null) return [];

    const args: Expr[] = [];
    while (!this.eof() && !this.isOp(')')) {
      if (this.matchOp(',')) continue;
      args.push(this.parseExpression());
    }
    if (!this.matchOp(')')) this.error('Expected ")" after the printf arguments.', this.peek().line);
    this.matchOp(';');

    const values = this.buildPrintfValues(format, args, start.line);
    return [{ kind: 'output', values, line: start.line }];
  }

  private buildPrintfValues(format: string, args: Expr[], line: number): Expr[] {
    let text = format;
    if (text.endsWith('\n')) text = text.slice(0, -1);
    if (text.endsWith('\r')) text = text.slice(0, -1);

    const parts: Expr[] = [];
    let literal = '';
    let argIndex = 0;
    let i = 0;

    const flush = (): void => {
      if (literal.length > 0) {
        parts.push({ kind: 'string', value: literal, line });
        literal = '';
      }
    };

    while (i < text.length) {
      if (text[i] !== '%') {
        literal += text[i];
        i += 1;
        continue;
      }
      if (text[i + 1] === '%') {
        literal += '%';
        i += 2;
        continue;
      }

      const specStart = i;
      i += 1;
      while (i < text.length && /[-+ #0]/.test(text[i])) i += 1;
      const hasWidth = /[0-9]/.test(text[i] ?? '') || text[i] === '*';
      while (i < text.length && /[0-9*]/.test(text[i])) i += 1;
      let hasPrecision = false;
      if (text[i] === '.') {
        hasPrecision = true;
        i += 1;
        while (i < text.length && /[0-9*]/.test(text[i])) i += 1;
      }
      while (i < text.length && /[hlLzjt]/.test(text[i])) i += 1;
      if (i >= text.length) {
        literal += text.slice(specStart);
        break;
      }
      const spec = text[i];
      i += 1;

      if (hasWidth || hasPrecision) {
        this.warn('printf width/precision is not preserved in the intermediate program.', line);
      }

      const arg = args[argIndex];
      if (spec === 's') {
        if (arg) {
          flush();
          parts.push(arg);
          argIndex += 1;
        } else {
          this.warn('printf has fewer arguments than format specifiers.', line);
          literal += text.slice(specStart, i);
        }
        continue;
      }
      if (spec === 'c') {
        if (arg) {
          flush();
          parts.push({ kind: 'call', name: 'chr', args: [arg], line });
          argIndex += 1;
        } else {
          this.warn('printf has fewer arguments than format specifiers.', line);
          literal += text.slice(specStart, i);
        }
        continue;
      }
      if ('diuoxXfFeEgG'.includes(spec)) {
        if (arg) {
          flush();
          parts.push({ kind: 'call', name: 'str', args: [arg], line });
          argIndex += 1;
        } else {
          this.warn('printf has fewer arguments than format specifiers.', line);
          literal += text.slice(specStart, i);
        }
        continue;
      }
      if (spec === 'p') {
        this.error('printf %p (pointers) is not supported.', line);
        literal += text.slice(specStart, i);
        continue;
      }
      this.warn(`printf format "%${spec}" is not supported; it was kept as text.`, line);
      literal += text.slice(specStart, i);
    }

    flush();

    if (argIndex < args.length) {
      this.warn('printf has more arguments than format specifiers; extra arguments were ignored.', line);
    }

    if (parts.length === 0) return [];
    return [buildConcat(parts, line)];
  }

  private parseScanf(): Statement[] {
    const start = this.advance(); // scanf
    const format = this.readFormatString('scanf');
    if (format === null) return [];

    const specs: string[] = [];
    for (let i = 0; i < format.length; i += 1) {
      if (format[i] !== '%') continue;
      if (format[i + 1] === '%') {
        i += 1;
        continue;
      }
      let j = i + 1;
      while (j < format.length && /[-+ #0-9.*hlLzjt]/.test(format[j])) j += 1;
      if (j < format.length) {
        specs.push(format[j]);
        i = j;
      }
    }

    const statements: Statement[] = [];
    let specIndex = 0;
    while (!this.eof() && !this.isOp(')')) {
      if (this.matchOp(',')) continue;
      const addressOf = this.matchOp('&');
      const targetToken = this.peek();
      if (targetToken.kind !== 'ident') {
        this.error('scanf arguments must be variables (optionally preceded by &).', targetToken.line);
        this.skipToParameterEnd();
        break;
      }
      this.advance();
      if (this.isOp('[')) {
        this.error('scanf into array elements is not supported.', targetToken.line);
        this.skipBalanced('[', ']');
      }
      const spec = specs[specIndex];
      specIndex += 1;
      let inputType: ValueType = 'number';
      if (spec === 's') inputType = 'string';
      else if (spec === 'c') {
        this.warn('scanf %c is treated as a numeric character code.', start.line);
      } else if (spec === undefined) {
        this.warn('scanf has more arguments than format specifiers; assuming a number.', start.line);
      } else if (!'diuoxXfFeEgG'.includes(spec)) {
        this.warn(`scanf format "%${spec}" is not supported; assuming a number.`, start.line);
      }
      if (!addressOf && inputType !== 'string' && spec !== 's') {
        this.warn(`scanf expects an address for "${targetToken.text}"; & was implied.`, targetToken.line);
      }
      this.symbols.set(targetToken.text, inputType);
      statements.push({ kind: 'input', name: targetToken.text, prompt: null, inputType, line: start.line });
    }
    if (!this.matchOp(')')) this.error('Expected ")" after the scanf arguments.', this.peek().line);
    this.matchOp(';');

    if (specIndex < specs.length) {
      this.warn('scanf has fewer arguments than format specifiers.', start.line);
    }
    return statements;
  }

  private parseCout(): Statement[] {
    const start = this.advance(); // cout
    const parts: Expr[] = [];
    const savedStopShift = this.stopShift;
    this.stopShift = true;

    while (!this.eof() && !this.isOp(';')) {
      if (this.matchOp('<<')) continue;
      if (this.isWord('endl') || this.isWord('std::endl')) {
        this.advance();
        continue;
      }
      const expr = this.parseExpression();
      if (expr.kind === 'string') {
        let value = expr.value;
        if (value.endsWith('\n')) value = value.slice(0, -1);
        if (value.length > 0) parts.push({ kind: 'string', value, line: expr.line });
        continue;
      }
      if (expr.kind === 'call' && expr.name.toLowerCase() === 'str') {
        parts.push(expr);
        continue;
      }
      parts.push({ kind: 'call', name: 'str', args: [expr], line: expr.line });
    }

    this.stopShift = savedStopShift;
    if (!this.matchOp(';')) this.error('Expected ";" after the cout statement.', this.peek().line);

    const values = parts.length > 0 ? [buildConcat(parts, start.line)] : [];
    return [{ kind: 'output', values, line: start.line }];
  }

  private parseCin(): Statement[] {
    const start = this.advance(); // cin
    const statements: Statement[] = [];

    while (!this.eof() && !this.isOp(';')) {
      if (this.matchOp('>>')) continue;
      const token = this.peek();
      if (token.kind !== 'ident') {
        this.error('std::cin expects a variable.', token.line);
        this.skipToSemicolon();
        return statements;
      }
      this.advance();
      if (this.isOp('.')) {
        this.error('std::cin member functions are not supported.', token.line);
        this.skipToSemicolon();
        return statements;
      }
      let inputType: ValueType = this.symbols.get(token.text) ?? 'number';
      if (inputType !== 'string' && inputType !== 'bool') inputType = 'number';
      this.symbols.set(token.text, inputType);
      statements.push({ kind: 'input', name: token.text, prompt: null, inputType, line: start.line });
    }

    if (!this.matchOp(';')) this.error('Expected ";" after the cin statement.', this.peek().line);
    return statements;
  }

  private parsePuts(): Statement[] {
    const start = this.advance();
    this.matchOp('(');
    let text = '';
    let saw = false;
    while (this.peek().kind === 'string') {
      saw = true;
      text += String(this.peek().value ?? '');
      this.advance();
    }
    if (!saw) {
      this.error('puts requires a string literal.', start.line);
      this.skipCallRemainder();
      return [];
    }
    if (text.endsWith('\n')) text = text.slice(0, -1);
    while (!this.eof() && !this.isOp(')')) this.advance();
    this.matchOp(')');
    this.matchOp(';');
    return [{ kind: 'output', values: [{ kind: 'string', value: text, line: start.line }], line: start.line }];
  }

  private parsePutchar(): Statement[] {
    const start = this.advance();
    this.matchOp('(');
    const arg = this.parseExpression();
    this.matchOp(')');
    this.matchOp(';');
    this.warn('putchar does not add a newline, while the intermediate output always does.', start.line);
    return [{ kind: 'output', values: [{ kind: 'call', name: 'chr', args: [arg], line: start.line }], line: start.line }];
  }

  /* ---------------------------------------------------------------- */
  /* Expressions                                                      */
  /* ---------------------------------------------------------------- */

  private parseExpression(): Expr {
    return this.parseConditional();
  }

  private parseConditional(): Expr {
    const condition = this.parseLogicalOr();
    if (this.isOp('?')) {
      this.advance();
      const whenTrue = this.parseExpression();
      this.warn('The ternary operator is approximated by its true branch.', condition.line);
      if (this.matchOp(':')) this.parseConditional();
      return whenTrue;
    }
    return condition;
  }

  private parseLogicalOr(): Expr {
    let left = this.parseLogicalAnd();
    while (this.isOp('||')) {
      const token = this.advance();
      const right = this.parseLogicalAnd();
      left = { kind: 'binary', op: '||', left, right, line: token.line };
    }
    return left;
  }

  private parseLogicalAnd(): Expr {
    let left = this.parseBitwiseOr();
    while (this.isOp('&&')) {
      const token = this.advance();
      const right = this.parseBitwiseOr();
      left = { kind: 'binary', op: '&&', left, right, line: token.line };
    }
    return left;
  }

  private parseBitwiseOr(): Expr {
    let left = this.parseBitwiseXor();
    while (this.isOp('|')) {
      const token = this.advance();
      const right = this.parseBitwiseXor();
      this.warn('Bitwise OR is approximated by logical OR.', token.line);
      left = { kind: 'binary', op: '||', left, right, line: token.line };
    }
    return left;
  }

  private parseBitwiseXor(): Expr {
    let left = this.parseBitwiseAnd();
    while (this.isOp('^')) {
      const token = this.advance();
      this.parseBitwiseAnd();
      this.error('Bitwise XOR is not supported.', token.line);
      left = { kind: 'number', value: 0, line: token.line };
    }
    return left;
  }

  private parseBitwiseAnd(): Expr {
    let left = this.parseEquality();
    while (this.isOp('&')) {
      const token = this.advance();
      const right = this.parseEquality();
      this.warn('Bitwise AND is approximated by logical AND.', token.line);
      left = { kind: 'binary', op: '&&', left, right, line: token.line };
    }
    return left;
  }

  private parseEquality(): Expr {
    let left = this.parseRelational();
    while (this.isOp('==') || this.isOp('!=')) {
      const token = this.advance();
      const right = this.parseRelational();
      left = { kind: 'binary', op: token.text as '==' | '!=', left, right, line: token.line };
    }
    return left;
  }

  private parseRelational(): Expr {
    let left = this.parseShift();
    while (this.isOp('<') || this.isOp('<=') || this.isOp('>') || this.isOp('>=')) {
      const token = this.advance();
      const right = this.parseShift();
      left = { kind: 'binary', op: token.text as '<' | '<=' | '>' | '>=', left, right, line: token.line };
    }
    return left;
  }

  private parseShift(): Expr {
    let left = this.parseAdditive();
    while (!this.stopShift && (this.isOp('<<') || this.isOp('>>'))) {
      const token = this.advance();
      this.parseAdditive();
      this.error('Bit-shift operators are not supported.', token.line);
      left = { kind: 'number', value: 0, line: token.line };
    }
    return left;
  }

  private parseAdditive(): Expr {
    let left = this.parseMultiplicative();
    while (this.isOp('+') || this.isOp('-')) {
      const token = this.advance();
      const right = this.parseMultiplicative();
      left = { kind: 'binary', op: token.text as '+' | '-', left, right, line: token.line };
    }
    return left;
  }

  private parseMultiplicative(): Expr {
    let left = this.parseUnary();
    while (this.isOp('*') || this.isOp('/') || this.isOp('%')) {
      const token = this.advance();
      const right = this.parseUnary();
      left = { kind: 'binary', op: token.text as '*' | '/' | '%', left, right, line: token.line };
    }
    return left;
  }

  private parseUnary(): Expr {
    const token = this.peek();

    if (this.isOp('!') || this.isOp('-') || this.isOp('+')) {
      this.advance();
      const operand = this.parseUnary();
      if (token.text === '+') return operand;
      return {
        kind: 'unary',
        op: token.text === '!' ? '!' : '-',
        operand,
        line: token.line,
      };
    }
    if (this.isOp('~')) {
      this.advance();
      const operand = this.parseUnary();
      this.warn('Bitwise complement is not supported.', token.line);
      return operand;
    }
    if (this.isOp('++') || this.isOp('--')) {
      this.advance();
      const operand = this.parseUnary();
      this.warn('Increment/decrement inside an expression is not represented in the IR.', token.line);
      return operand;
    }
    if (this.isOp('*')) {
      this.advance();
      const operand = this.parseUnary();
      this.warn('Pointer dereference is not supported; the pointer itself was used.', token.line);
      return operand;
    }
    if (this.isOp('&')) {
      this.advance();
      const operand = this.parseUnary();
      this.warn('Address-of is only supported inside scanf.', token.line);
      return operand;
    }
    if (this.isWord('sizeof')) {
      this.advance();
      if (this.isOp('(')) this.skipBalanced('(', ')');
      else this.parseUnary();
      this.warn('sizeof is not supported; using 0.', token.line);
      return { kind: 'number', value: 0, line: token.line };
    }
    if (this.isWord('static_cast') || this.isWord('dynamic_cast') || this.isWord('reinterpret_cast') || this.isWord('const_cast')) {
      this.advance();
      if (this.isOp('<')) this.skipBalanced('<', '>');
      if (this.isOp('(')) this.skipBalanced('(', ')');
      const operand = this.parseUnary();
      this.warn('C++ casts are treated as their operand.', token.line);
      return operand;
    }

    // C-style cast: (type) expression
    if (this.isOp('(') && this.isTypeStart(this.peek(1))) {
      const save = this.pos;
      this.advance();
      const castType = this.parseType();
      if (castType && this.matchOp(')')) {
        const operand = this.parseUnary();
        if (castType.raw.includes('char')) {
          // Character casts are numeric conversions in the IR.
          return operand;
        }
        return operand;
      }
      this.pos = save;
    }

    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();

    for (;;) {
      if (this.isOp('[')) {
        const bracket = this.advance();
        const index = this.parseExpression();
        if (!this.matchOp(']')) this.error('Expected "]" after the subscript.', this.peek().line);
        if (expr.kind === 'var') {
          expr = { kind: 'index', name: expr.name, index, line: bracket.line };
        } else {
          this.error('Only plain variables can be indexed.', bracket.line);
          expr = { kind: 'index', name: '<expr>', index, line: bracket.line };
        }
        continue;
      }

      if (this.isOp('(')) {
        if (expr.kind === 'var') {
          expr = this.parseCall(expr.name, expr.line);
        } else {
          this.error('Indirect calls are not supported.', this.peek().line);
          this.skipBalanced('(', ')');
        }
        continue;
      }

      if (this.isOp('.') || this.isOp('->')) {
        const token = this.advance();
        this.error('Member access is not supported.', token.line);
        if (this.peek().kind === 'ident') this.advance();
        if (this.isOp('(')) this.skipBalanced('(', ')');
        continue;
      }

      if (this.isOp('++') || this.isOp('--')) {
        const token = this.advance();
        this.warn('Increment/decrement inside an expression is not represented in the IR.', token.line);
        continue;
      }

      break;
    }

    return expr;
  }

  private parseCall(name: string, line: number): Expr {
    this.matchOp('(');
    const args: Expr[] = [];
    if (!this.isOp(')')) {
      for (;;) {
        args.push(this.parseExpression());
        if (!this.matchOp(',')) break;
        if (this.isOp(')')) break;
      }
    }
    if (!this.matchOp(')')) this.error('Expected ")" after the function arguments.', this.peek().line);

    if (name === 'printf' || name === 'std::printf' || name === 'scanf' || name === 'std::scanf' || name === 'gets') {
      this.error(`${name} is only supported as a standalone statement.`, line);
      return { kind: 'number', value: 0, line };
    }

    return { kind: 'call', name, args, line };
  }

  private parsePrimary(): Expr {
    const token = this.peek();

    if (token.kind === 'number') {
      this.advance();
      return { kind: 'number', value: Number(token.value ?? 0), line: token.line };
    }

    if (token.kind === 'char') {
      this.advance();
      return { kind: 'number', value: Number(token.value ?? 0), line: token.line };
    }

    if (token.kind === 'string') {
      let value = String(token.value ?? '');
      const line = token.line;
      this.advance();
      while (this.peek().kind === 'string') {
        value += String(this.peek().value ?? '');
        this.advance();
      }
      return { kind: 'string', value, line };
    }

    if (token.kind === 'ident') {
      if (token.text === 'true' || token.text === 'false') {
        this.advance();
        return { kind: 'bool', value: token.text === 'true', line: token.line };
      }
      if (token.text === 'NULL' || token.text === 'nullptr') {
        this.advance();
        return { kind: 'number', value: 0, line: token.line };
      }
      if (token.text === 'this') {
        this.advance();
        this.error('"this" is not supported.', token.line);
        return { kind: 'number', value: 0, line: token.line };
      }
      if (C_KEYWORDS.has(token.text) && !['true', 'false', 'NULL', 'nullptr'].includes(token.text)) {
        throw new CParseFailure(`Unexpected keyword "${token.text}" in an expression.`, token.line);
      }
      this.advance();
      return { kind: 'var', name: token.text, line: token.line };
    }

    if (this.matchOp('(')) {
      const expr = this.parseExpression();
      if (!this.matchOp(')')) this.error('Expected ")".', this.peek().line);
      return expr;
    }

    if (this.isOp('{')) {
      this.error('Initialiser lists are only supported in declarations.', token.line);
      this.skipBalanced('{', '}');
      return { kind: 'array', elements: [], line: token.line };
    }

    throw new CParseFailure(`Expected an expression but found "${token.text || 'end of file'}".`, token.line);
  }
}

export function parseC(source: string, dialect: CDialect = 'c'): ParseResult {
  try {
    const parser = new CParser(typeof source === 'string' ? source : '', dialect);
    return parser.parse();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown parser failure.';
    return {
      program: emptyProgram(dialect),
      diagnostics: [{ line: 1, message: `Could not parse ${dialect === 'cpp' ? 'C++' : 'C'}: ${message}`, severity: 'error' }],
    };
  }
}
