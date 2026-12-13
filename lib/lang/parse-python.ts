/**
 * Lowe CodeLab — Python parser.
 *
 * Python is indentation based, so this parser first normalises the source into
 * logical lines (joining backslash/bracket continuations and stripping
 * comments), then parses suites by indentation. It supports the teaching
 * subset: assignments, input/print, if/elif/else, while, for-range, def,
 * return, lists and the usual operators. Unsupported constructs (imports,
 * classes, comprehensions, ...) produce diagnostics instead of exceptions.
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

/* ------------------------------------------------------------------ */
/* Tokens                                                             */
/* ------------------------------------------------------------------ */

type PyTokenKind = 'number' | 'string' | 'fstring' | 'ident' | 'op';

interface PyToken {
  kind: PyTokenKind;
  text: string;
  value?: number | string;
  line: number;
  column: number;
}

class PyParseFailure {
  constructor(
    public readonly message: string,
    public readonly line: number,
  ) {}
}

const PY_ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '//=', '**=']);

const PY_KEYWORDS = new Set([
  'False',
  'None',
  'True',
  'and',
  'as',
  'assert',
  'async',
  'await',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'nonlocal',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'try',
  'while',
  'with',
  'yield',
]);

function isPyDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isPyIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isPyIdentPart(ch: string): boolean {
  return isPyIdentStart(ch) || isPyDigit(ch);
}

function decodePyEscape(ch: string): string {
  switch (ch) {
    case 'n':
      return '\n';
    case 't':
      return '\t';
    case 'r':
      return '\r';
    case '\\':
      return '\\';
    case '"':
      return '"';
    case "'":
      return "'";
    case '0':
      return '\0';
    default:
      return ch;
  }
}

/** Strip a Python comment, respecting string literals. */
function stripPyComment(line: string): string {
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (ch === '#') return line.slice(0, i);
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const triple = line.startsWith(quote.repeat(3), i);
      if (triple) {
        i += 3;
        while (i < line.length && !line.startsWith(quote.repeat(3), i)) i += 1;
        i += 3;
        continue;
      }
      i += 1;
      while (i < line.length && line[i] !== quote) {
        if (line[i] === '\\') i += 1;
        i += 1;
      }
      i += 1;
      continue;
    }
    i += 1;
  }
  return line;
}

/** Bracket nesting depth outside strings. */
function scanDepth(text: string): number {
  let depth = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const triple = text.startsWith(quote.repeat(3), i);
      if (triple) {
        i += 3;
        while (i < text.length && !text.startsWith(quote.repeat(3), i)) i += 1;
        i += 3;
        continue;
      }
      i += 1;
      while (i < text.length && text[i] !== quote) {
        if (text[i] === '\\') i += 1;
        i += 1;
      }
      i += 1;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    i += 1;
  }
  return depth;
}

interface SourceLine {
  text: string;
  indent: number;
  line: number;
}

function computeIndent(raw: string): number {
  let indent = 0;
  for (const ch of raw) {
    if (ch === ' ') indent += 1;
    else if (ch === '\t') indent += 4;
    else if (ch === '\f') indent = 0;
    else break;
  }
  return indent;
}

function logicalLines(source: string, diagnostics: Diagnostic[]): SourceLine[] {
  const rawLines = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const result: SourceLine[] = [];
  let buffer = '';
  let bufferIndent = 0;
  let bufferLine = 1;

  for (let index = 0; index < rawLines.length; index += 1) {
    const raw = rawLines[index];
    const lineNumber = index + 1;
    const code = stripPyComment(raw);
    if (buffer.length === 0) {
      const trimmed = code.trim();
      if (trimmed.length === 0) continue;
      bufferIndent = computeIndent(raw);
      bufferLine = lineNumber;
      buffer = trimmed;
    } else {
      buffer += ' ' + code.trim();
    }

    // Backslash continuation.
    if (buffer.endsWith('\\')) {
      buffer = buffer.slice(0, -1).trimEnd();
      continue;
    }

    if (scanDepth(buffer) > 0) continue;

    if (buffer.trim().length > 0) {
      result.push({ text: buffer.trim(), indent: bufferIndent, line: bufferLine });
    }
    buffer = '';
  }

  if (buffer.trim().length > 0) {
    diagnostics.push({
      line: bufferLine,
      message: 'Unclosed bracket or continuation at end of file; recovered at end of input.',
      severity: 'error',
    });
    result.push({ text: buffer.trim(), indent: bufferIndent, line: bufferLine });
  }

  return result;
}

const PY_OPERATORS = [
  '**=',
  '//=',
  '>>=',
  '<<=',
  '**',
  '//',
  '==',
  '!=',
  '<=',
  '>=',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  ':=',
  '->',
  '<<',
  '>>',
  '&',
  '|',
  '^',
  '~',
  '@',
  '+',
  '-',
  '*',
  '/',
  '%',
  '=',
  '<',
  '>',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  ',',
  ':',
  '.',
  ';',
];

function tokenizePyLine(text: string, line: number, diagnostics: Diagnostic[]): PyToken[] {
  const tokens: PyToken[] = [];
  let i = 0;
  let column = 1;

  const push = (kind: PyTokenKind, tokenText: string, value?: number | string): void => {
    tokens.push({ kind, text: tokenText, value, line, column });
  };

  while (i < text.length) {
    const ch = text[i];
    if (ch === ' ' || ch === '\t' || ch === '\f' || ch === '\v') {
      i += 1;
      column += 1;
      continue;
    }

    // String literal with an optional prefix (f"", r"", b"", rb"", ...).
    const prefixMatch = /^([rRbBuUfF]{0,2})(["'])/.exec(text.slice(i, i + 4));
    if (prefixMatch) {
      const prefix = prefixMatch[1];
      const quote = prefixMatch[2];
      const isRaw = /r/i.test(prefix);
      const isF = /f/i.test(prefix);
      let j = i + prefix.length;
      const quoteStart = j;
      const triple = text.startsWith(quote.repeat(3), j);
      if (triple) {
        j += 3;
        const close = text.indexOf(quote.repeat(3), j);
        if (close < 0) {
          diagnostics.push({ line, message: 'Unterminated triple-quoted string.', severity: 'error' });
          j = text.length;
        } else {
          j = close + 3;
        }
      } else {
        j += 1;
        while (j < text.length && text[j] !== quote) {
          if (text[j] === '\\') j += 2;
          else j += 1;
        }
        if (j < text.length && text[j] === quote) j += 1;
        else {
          diagnostics.push({ line, message: 'Unterminated string literal.', severity: 'error' });
        }
      }
      const rawText = text.slice(quoteStart + (triple ? 3 : 1), triple ? j - 3 : Math.max(quoteStart + 1, j - 1));
      const value = isRaw ? rawText : decodePyString(rawText);
      push(isF ? 'fstring' : 'string', value, value);
      column += j - i;
      i = j;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      const triple = text.startsWith(quote.repeat(3), i);
      let j = i + (triple ? 3 : 1);
      if (triple) {
        const close = text.indexOf(quote.repeat(3), j);
        if (close < 0) {
          diagnostics.push({ line, message: 'Unterminated triple-quoted string.', severity: 'error' });
          j = text.length;
        } else {
          j = close + 3;
        }
      } else {
        while (j < text.length && text[j] !== quote) {
          if (text[j] === '\\') j += 2;
          else j += 1;
        }
        if (j < text.length && text[j] === quote) j += 1;
        else diagnostics.push({ line, message: 'Unterminated string literal.', severity: 'error' });
      }
      const rawText = text.slice(i + (triple ? 3 : 1), triple ? Math.max(i + 3, j - 3) : Math.max(i + 1, j - 1));
      const value = decodePyString(rawText);
      push('string', value, value);
      column += j - i;
      i = j;
      continue;
    }

    // Numbers.
    if (isPyDigit(ch) || (ch === '.' && isPyDigit(text[i + 1] ?? ''))) {
      const startColumn = column;
      let raw = '';
      if (ch === '0' && (text[i + 1] === 'x' || text[i + 1] === 'X')) {
        raw = text.slice(i, i + 2);
        i += 2;
        while (i < text.length && /[0-9a-fA-F_]/.test(text[i])) {
          raw += text[i];
          i += 1;
        }
        const value = Number.parseInt(raw.replace(/_/g, ''), 16);
        push('number', raw, Number.isFinite(value) ? value : 0);
      } else if (ch === '0' && (text[i + 1] === 'b' || text[i + 1] === 'B')) {
        raw = text.slice(i, i + 2);
        i += 2;
        while (i < text.length && /[01_]/.test(text[i])) {
          raw += text[i];
          i += 1;
        }
        const value = Number.parseInt(raw.slice(2).replace(/_/g, ''), 2);
        push('number', raw, Number.isFinite(value) ? value : 0);
      } else if (ch === '0' && (text[i + 1] === 'o' || text[i + 1] === 'O')) {
        raw = text.slice(i, i + 2);
        i += 2;
        while (i < text.length && /[0-7_]/.test(text[i])) {
          raw += text[i];
          i += 1;
        }
        const value = Number.parseInt(raw.slice(2).replace(/_/g, ''), 8);
        push('number', raw, Number.isFinite(value) ? value : 0);
      } else {
        while (i < text.length && (isPyDigit(text[i]) || text[i] === '_')) {
          raw += text[i];
          i += 1;
        }
        if (text[i] === '.' && isPyDigit(text[i + 1] ?? '')) {
          raw += '.';
          i += 1;
          while (i < text.length && (isPyDigit(text[i]) || text[i] === '_')) {
            raw += text[i];
            i += 1;
          }
        }
        if (text[i] === 'e' || text[i] === 'E') {
          const save = i;
          let exp = text[i];
          i += 1;
          if (text[i] === '+' || text[i] === '-') {
            exp += text[i];
            i += 1;
          }
          if (isPyDigit(text[i] ?? '')) {
            while (i < text.length && isPyDigit(text[i])) {
              exp += text[i];
              i += 1;
            }
            raw += exp;
          } else {
            i = save;
          }
        }
        const value = Number(raw.replace(/_/g, ''));
        push('number', raw, Number.isFinite(value) ? value : 0);
      }
      column += i - (startColumn - 1);
      continue;
    }

    // Identifiers.
    if (isPyIdentStart(ch)) {
      const startColumn = column;
      let name = '';
      while (i < text.length && isPyIdentPart(text[i])) {
        name += text[i];
        i += 1;
        column += 1;
      }
      push('ident', name);
      if (startColumn === column) column += 1;
      continue;
    }

    // Operators.
    let matched = '';
    for (const op of PY_OPERATORS) {
      if (text.startsWith(op, i)) {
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

    diagnostics.push({ line, message: `Unexpected character '${ch}'.`, severity: 'error' });
    i += 1;
    column += 1;
  }

  return tokens;
}

function decodePyString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i] === '\\' && i + 1 < raw.length) {
      out += decodePyEscape(raw[i + 1]);
      i += 1;
    } else {
      out += raw[i];
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Expression parser                                                  */
/* ------------------------------------------------------------------ */

class PyExpressionParser {
  private index = 0;

  constructor(
    private readonly tokens: PyToken[],
    private readonly line: number,
    private readonly diagnostics: Diagnostic[],
  ) {}

  atEnd(): boolean {
    return this.index >= this.tokens.length;
  }

  private peek(offset = 0): PyToken | undefined {
    return this.tokens[this.index + offset];
  }

  private advance(): PyToken {
    const token = this.tokens[this.index];
    this.index += 1;
    return token;
  }

  private isOp(op: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token !== undefined && token.kind === 'op' && token.text === op;
  }

  private matchOp(op: string): boolean {
    if (!this.isOp(op)) return false;
    this.advance();
    return true;
  }

  private isWord(word: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token !== undefined && token.kind === 'ident' && token.text === word;
  }

  private fail(message: string): never {
    throw new PyParseFailure(message, this.line);
  }

  parse(): Expr {
    return this.parseOr();
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.isWord('or')) {
      this.advance();
      const right = this.parseAnd();
      left = { kind: 'binary', op: '||', left, right, line: this.line };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseNot();
    while (this.isWord('and')) {
      this.advance();
      const right = this.parseNot();
      left = { kind: 'binary', op: '&&', left, right, line: this.line };
    }
    return left;
  }

  private parseNot(): Expr {
    if (this.isWord('not')) {
      this.advance();
      const operand = this.parseNot();
      return { kind: 'unary', op: '!', operand, line: this.line };
    }
    return this.parseComparison();
  }

  private parseComparison(): Expr {
    let left = this.parseAdditive();
    const operands: Expr[] = [left];
    const ops: Array<'==' | '!=' | '<' | '<=' | '>' | '>='> = [];

    for (;;) {
      const token = this.peek();
      if (!token) break;
      let op: '==' | '!=' | '<' | '<=' | '>' | '>=' | null = null;

      if (token.kind === 'op') {
        if (token.text === '==') op = '==';
        else if (token.text === '!=') op = '!=';
        else if (token.text === '<') op = '<';
        else if (token.text === '<=') op = '<=';
        else if (token.text === '>') op = '>';
        else if (token.text === '>=') op = '>=';
        else if (token.text === '<>' ) op = '!=';
      } else if (token.kind === 'ident' && token.text === 'in') {
        this.diagnostics.push({
          line: this.line,
          message: 'Membership tests (in) are not supported; the condition was treated as false.',
          severity: 'error',
        });
        this.advance();
        this.parseAdditive();
        return { kind: 'bool', value: false, line: this.line };
      } else if (token.kind === 'ident' && token.text === 'is') {
        this.advance();
        if (this.isWord('not')) {
          this.advance();
          op = '!=';
        } else {
          op = '==';
        }
        this.diagnostics.push({
          line: this.line,
          message: 'Identity comparison (is) is lowered to equality.',
          severity: 'warning',
        });
      } else if (
        token.kind === 'ident' &&
        token.text === 'not' &&
        this.isWord('in', 1)
      ) {
        this.diagnostics.push({
          line: this.line,
          message: 'Membership tests (in) are not supported; the condition was treated as false.',
          severity: 'error',
        });
        this.advance();
        this.advance();
        this.parseAdditive();
        return { kind: 'bool', value: false, line: this.line };
      }

      if (!op) break;
      this.advance();
      const right = this.parseAdditive();
      operands.push(right);
      ops.push(op);
    }

    if (ops.length === 0) return left;
    if (ops.length === 1) {
      left = { kind: 'binary', op: ops[0], left: operands[0], right: operands[1], line: this.line };
      return left;
    }

    // Chained comparison: a < b < c  ->  (a < b) && (b < c)
    let result: Expr | null = null;
    for (let i = 0; i < ops.length; i += 1) {
      const comparison: Expr = {
        kind: 'binary',
        op: ops[i],
        left: operands[i],
        right: operands[i + 1],
        line: this.line,
      };
      result = result === null ? comparison : { kind: 'binary', op: '&&', left: result, right: comparison, line: this.line };
    }
    return result ?? left;
  }

  private parseAdditive(): Expr {
    let left = this.parseMultiplicative();
    while (this.isOp('+') || this.isOp('-')) {
      const token = this.advance();
      const right = this.parseMultiplicative();
      left = { kind: 'binary', op: token.text as '+' | '-', left, right, line: this.line };
    }
    return left;
  }

  private parseMultiplicative(): Expr {
    let left = this.parseUnary();
    for (;;) {
      if (this.isOp('*') || this.isOp('/') || this.isOp('%')) {
        const token = this.advance();
        const right = this.parseUnary();
        left = { kind: 'binary', op: token.text as '*' | '/' | '%', left, right, line: this.line };
        continue;
      }
      if (this.isOp('//')) {
        this.advance();
        const right = this.parseUnary();
        const division: Expr = { kind: 'binary', op: '/', left, right, line: this.line };
        left = { kind: 'call', name: 'floor', args: [division], line: this.line };
        continue;
      }
      if (this.isOp('@')) {
        this.advance();
        this.parseUnary();
        this.diagnostics.push({ line: this.line, message: 'Matrix multiplication is not supported.', severity: 'error' });
        left = { kind: 'number', value: 0, line: this.line };
        continue;
      }
      break;
    }
    return left;
  }

  private parseUnary(): Expr {
    if (this.isOp('-') || this.isOp('+')) {
      const token = this.advance();
      const operand = this.parseUnary();
      if (token.text === '+') return operand;
      return { kind: 'unary', op: '-', operand, line: this.line };
    }
    if (this.isOp('~')) {
      this.advance();
      const operand = this.parseUnary();
      this.diagnostics.push({ line: this.line, message: 'Bitwise complement is not supported.', severity: 'warning' });
      return operand;
    }
    return this.parsePower();
  }

  private parsePower(): Expr {
    const base = this.parsePostfix();
    if (this.isOp('**')) {
      this.advance();
      const exponent = this.parseUnary();
      return { kind: 'call', name: 'pow', args: [base, exponent], line: this.line };
    }
    return base;
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    for (;;) {
      if (this.isOp('[')) {
        const bracket = this.advance();
        if (expr.kind === 'var') {
          const indexExpr = this.parseExpressionUntilBracket();
          expr = { kind: 'index', name: expr.name, index: indexExpr, line: bracket.line };
        } else {
          this.diagnostics.push({
            line: this.line,
            message: 'Only plain variables can be indexed; the index was ignored.',
            severity: 'error',
          });
          this.skipBalanced('[', ']');
        }
        continue;
      }
      if (this.isOp('(')) {
        this.diagnostics.push({
          line: this.line,
          message: 'Calling the result of an expression is not supported.',
          severity: 'error',
        });
        this.skipBalanced('(', ')');
        continue;
      }
      if (this.isOp('.')) {
        this.advance();
        if (this.peek()?.kind === 'ident') this.advance();
        this.diagnostics.push({
          line: this.line,
          message: 'Attribute access is not supported.',
          severity: 'error',
        });
        continue;
      }
      break;
    }
    return expr;
  }

  private parseExpressionUntilBracket(): Expr {
    // Supports a single index expression; slices are diagnosed and reduced.
    const expr = this.parseOr();
    if (this.isOp(':')) {
      this.diagnostics.push({
        line: this.line,
        message: 'Slicing is not supported; the slice bound was ignored.',
        severity: 'error',
      });
      while (!this.isOp(']') && !this.atEnd()) this.advance();
    }
    if (!this.matchOp(']')) {
      this.diagnostics.push({ line: this.line, message: 'Expected "]" after the index.', severity: 'error' });
    }
    return expr;
  }

  private skipBalanced(open: string, close: string): void {
    if (!this.isOp(open)) return;
    let depth = 0;
    while (!this.atEnd()) {
      const token = this.advance();
      if (token.kind === 'op' && token.text === open) depth += 1;
      else if (token.kind === 'op' && token.text === close) {
        depth -= 1;
        if (depth <= 0) return;
      }
    }
  }

  private parsePrimary(): Expr {
    const token = this.peek();
    if (!token) this.fail('Expected an expression but reached the end of the line.');

    if (token.kind === 'number') {
      this.advance();
      return { kind: 'number', value: Number(token.value ?? 0), line: this.line };
    }
    if (token.kind === 'string') {
      this.advance();
      return { kind: 'string', value: String(token.value ?? ''), line: this.line };
    }
    if (token.kind === 'fstring') {
      this.advance();
      return this.parseFString(String(token.value ?? ''));
    }
    if (token.kind === 'ident') {
      if (token.text === 'True' || token.text === 'False') {
        this.advance();
        return { kind: 'bool', value: token.text === 'True', line: this.line };
      }
      if (token.text === 'None') {
        this.advance();
        this.diagnostics.push({ line: this.line, message: 'None is not supported; using 0 instead.', severity: 'error' });
        return { kind: 'number', value: 0, line: this.line };
      }
      if (token.text === 'lambda') {
        this.diagnostics.push({ line: this.line, message: 'Lambda expressions are not supported.', severity: 'error' });
        this.advance();
        this.skipBalanced('(', ')');
        return { kind: 'number', value: 0, line: this.line };
      }
      if (PY_KEYWORDS.has(token.text) && !['True', 'False'].includes(token.text)) {
        this.fail(`Unexpected keyword "${token.text}" in an expression.`);
      }

      this.advance();
      let name = token.text;
      while (this.isOp('.') && this.peek(1)?.kind === 'ident') {
        this.advance();
        const attr = this.advance();
        name += '.' + attr.text;
      }

      if (this.isOp('(')) {
        const args = this.parseCallArguments();
        return { kind: 'call', name, args, line: this.line };
      }
      if (name.includes('.')) {
        this.diagnostics.push({
          line: this.line,
          message: `Attribute access "${name}" is not supported.`,
          severity: 'error',
        });
      }
      return { kind: 'var', name, line: this.line };
    }

    if (this.matchOp('(')) {
      const first = this.parseOr();
      if (this.matchOp(',')) {
        this.diagnostics.push({
          line: this.line,
          message: 'Tuples are not supported; only the first element was kept.',
          severity: 'error',
        });
        while (!this.isOp(')') && !this.atEnd()) this.advance();
      }
      if (!this.matchOp(')')) this.diagnostics.push({ line: this.line, message: 'Expected ")".', severity: 'error' });
      return first;
    }

    if (this.matchOp('[')) {
      const elements: Expr[] = [];
      let comprehension = false;
      if (!this.isOp(']')) {
        for (;;) {
          if (this.isWord('for') || this.isWord('if') || this.isWord('async')) {
            comprehension = true;
            break;
          }
          elements.push(this.parseOr());
          if (this.matchOp(',')) {
            if (this.isOp(']')) break;
            continue;
          }
          if (this.isWord('for') || this.isWord('if') || this.isWord('async')) {
            comprehension = true;
          }
          break;
        }
      }
      if (comprehension) {
        this.diagnostics.push({
          line: this.line,
          message: 'List comprehensions are not supported.',
          severity: 'error',
        });
      }
      while (!this.isOp(']') && !this.atEnd()) this.advance();
      this.matchOp(']');
      return { kind: 'array', elements, line: this.line };
    }

    if (this.isOp('{')) {
      this.diagnostics.push({
        line: this.line,
        message: 'Dictionaries and sets are not supported.',
        severity: 'error',
      });
      this.skipBalanced('{', '}');
      return { kind: 'array', elements: [], line: this.line };
    }

    this.fail(`Expected an expression but found "${token.text}".`);
  }

  private parseCallArguments(): Expr[] {
    this.matchOp('(');
    const args: Expr[] = [];
    if (!this.isOp(')')) {
      for (;;) {
        if (this.isOp('*') || this.isOp('**')) {
          this.diagnostics.push({
            line: this.line,
            message: 'Star arguments are not supported.',
            severity: 'error',
          });
          this.advance();
        }
        // Keyword argument: name=value. The name is not represented in the IR.
        if (this.peek()?.kind === 'ident' && this.isOp('=', 1)) {
          const keyword = this.advance();
          this.advance();
          this.diagnostics.push({
            line: this.line,
            message: `Keyword argument "${keyword.text}" is ignored by the language engine.`,
            severity: 'warning',
          });
        }
        args.push(this.parseOr());
        if (!this.matchOp(',')) break;
        if (this.isOp(')')) break;
      }
    }
    if (!this.matchOp(')')) this.diagnostics.push({ line: this.line, message: 'Expected ")".', severity: 'error' });
    return args;
  }

  private parseFString(content: string): Expr {
    const parts: Expr[] = [];
    let literal = '';
    let i = 0;

    const flush = (): void => {
      if (literal.length > 0) {
        parts.push({ kind: 'string', value: literal, line: this.line });
        literal = '';
      }
    };

    while (i < content.length) {
      if (content.startsWith('{{', i)) {
        literal += '{';
        i += 2;
        continue;
      }
      if (content.startsWith('}}', i)) {
        literal += '}';
        i += 2;
        continue;
      }
      if (content[i] === '{') {
        let depth = 1;
        let j = i + 1;
        while (j < content.length && depth > 0) {
          if (content[j] === '{') depth += 1;
          else if (content[j] === '}') depth -= 1;
          j += 1;
        }
        if (depth !== 0) {
          this.diagnostics.push({ line: this.line, message: 'Unterminated f-string expression.', severity: 'error' });
          literal += content.slice(i);
          break;
        }
        const expressionText = content.slice(i + 1, j - 1).trim();
        flush();
        try {
          const tokens = tokenizePyLine(expressionText, this.line, this.diagnostics);
          const parser = new PyExpressionParser(tokens, this.line, this.diagnostics);
          const expr = parser.parse();
          if (!parser.atEnd()) {
            this.diagnostics.push({
              line: this.line,
              message: 'Unexpected tokens inside the f-string expression.',
              severity: 'error',
            });
          }
          parts.push(this.coerceToString(expr));
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Invalid f-string expression.';
          this.diagnostics.push({ line: this.line, message, severity: 'error' });
        }
        i = j;
        continue;
      }
      literal += content[i];
      i += 1;
    }
    flush();
    return buildStringConcat(parts, this.line);
  }

  private coerceToString(expr: Expr): Expr {
    if (expr.kind === 'string') return expr;
    return { kind: 'call', name: 'str', args: [expr], line: this.line };
  }
}

function buildStringConcat(parts: Expr[], line: number): Expr {
  const flattened: Expr[] = [];
  for (const part of parts) {
    if (part.kind === 'string' && part.value.length === 0) continue;
    const last = flattened[flattened.length - 1];
    if (part.kind === 'string' && last?.kind === 'string') {
      flattened[flattened.length - 1] = {
        kind: 'string',
        value: last.value + part.value,
        line,
      };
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

/* ------------------------------------------------------------------ */
/* Statement parser                                                   */
/* ------------------------------------------------------------------ */

function typeFromAnnotation(name: string): ValueType {
  switch (name.toLowerCase()) {
    case 'int':
    case 'float':
    case 'complex':
      return 'number';
    case 'str':
    case 'string':
      return 'string';
    case 'bool':
      return 'bool';
    case 'list':
    case 'tuple':
    case 'set':
      return 'array';
    default:
      return 'any';
  }
}

function inferExprType(expr: Expr, symbols?: Map<string, ValueType>): ValueType {
  switch (expr.kind) {
    case 'number':
      return 'number';
    case 'string':
      return 'string';
    case 'bool':
      return 'bool';
    case 'array':
      return 'array';
    case 'var':
      return symbols?.get(expr.name) ?? 'any';
    case 'unary':
      return expr.op === '!' ? 'bool' : 'number';
    case 'binary': {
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
      if (expr.op === '+' && (inferExprType(expr.left, symbols) === 'string' || inferExprType(expr.right, symbols) === 'string')) {
        return 'string';
      }
      return 'number';
    }
    case 'call': {
      const name = expr.name.toLowerCase();
      if (name === 'str' || name === 'chr' || name === 'input') return 'string';
      if (name === 'int' || name === 'float' || name === 'pow' || name === 'floor' || name === 'ceil' || name === 'round') {
        return 'number';
      }
      if (name === 'bool') return 'bool';
      return 'any';
    }
    case 'index':
      return 'any';
  }
}

function splitTopLevel(tokens: PyToken[], separator: string): PyToken[][] {
  const groups: PyToken[][] = [];
  let current: PyToken[] = [];
  let depth = 0;
  for (const token of tokens) {
    if (token.kind === 'op') {
      if (token.text === '(' || token.text === '[' || token.text === '{') depth += 1;
      else if (token.text === ')' || token.text === ']' || token.text === '}') depth = Math.max(0, depth - 1);
      else if (token.text === separator && depth === 0) {
        groups.push(current);
        current = [];
        continue;
      }
    }
    current.push(token);
  }
  groups.push(current);
  return groups;
}

function findMatching(tokens: PyToken[], openIndex: number): number {
  const open = tokens[openIndex]?.text;
  const close = open === '(' ? ')' : open === '[' ? ']' : '}';
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.kind !== 'op') continue;
    if (token.text === open) depth += 1;
    else if (token.text === close) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findTopLevelColon(tokens: PyToken[]): number {
  let depth = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.kind !== 'op') continue;
    if (token.text === '(' || token.text === '[' || token.text === '{') depth += 1;
    else if (token.text === ')' || token.text === ']' || token.text === '}') depth = Math.max(0, depth - 1);
    else if (token.text === ':' && depth === 0) return i;
  }
  return -1;
}

function findAssignmentIndices(tokens: PyToken[]): number[] {
  const result: number[] = [];
  let depth = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.kind !== 'op') continue;
    if (token.text === '(' || token.text === '[' || token.text === '{') depth += 1;
    else if (token.text === ')' || token.text === ']' || token.text === '}') depth = Math.max(0, depth - 1);
    else if (depth === 0 && PY_ASSIGN_OPS.has(token.text)) result.push(i);
  }
  return result;
}

class PythonParser {
  private readonly lines: SourceLine[];
  private index = 0;
  private readonly diagnostics: Diagnostic[] = [];
  private readonly body: Statement[] = [];
  private readonly functions: FunctionDef[] = [];
  private readonly symbols = new Map<string, ValueType>();
  private readonly functionReturns = new Map<string, ValueType>();
  private syntheticCounter = 0;

  constructor(source: string) {
    this.lines = logicalLines(source, this.diagnostics);
    for (const diag of this.diagnostics) {
      // keep diagnostics generated during line splitting
      void diag;
    }
  }

  parse(): ParseResult {
    if (this.lines.length === 0) {
      this.diagnostics.push({ line: 1, message: 'Source is empty.', severity: 'info' });
      return { program: emptyProgram('python'), diagnostics: this.diagnostics };
    }

    let guard = 0;
    while (this.index < this.lines.length) {
      if (++guard > 100000) {
        this.diagnostics.push({ line: this.peekLine()?.line ?? 1, message: 'Parser stopped while recovering.', severity: 'error' });
        break;
      }
      const before = this.index;
      this.guardLine(() => this.parseLineInto(this.body, true));
      if (this.index === before) this.index += 1;
    }

    const program: Program = { language: 'python', body: this.body, functions: this.functions };
    return { program, diagnostics: this.diagnostics };
  }

  private peekLine(): SourceLine | undefined {
    return this.lines[this.index];
  }

  private error(message: string, line = this.peekLine()?.line ?? 1): void {
    this.diagnostics.push({ line, message, severity: 'error' });
  }

  private warn(message: string, line = this.peekLine()?.line ?? 1): void {
    this.diagnostics.push({ line, message, severity: 'warning' });
  }

  private guardLine(fn: () => void): void {
    try {
      fn();
    } catch (error) {
      if (error instanceof PyParseFailure) {
        this.diagnostics.push({ line: error.line, message: error.message, severity: 'error' });
      } else if (error instanceof Error) {
        this.diagnostics.push({ line: this.peekLine()?.line ?? 1, message: `Internal parse error: ${error.message}`, severity: 'error' });
      } else {
        this.diagnostics.push({ line: this.peekLine()?.line ?? 1, message: 'Internal parse error.', severity: 'error' });
      }
    }
  }

  private parseLineInto(out: Statement[], topLevel: boolean): void {
    const line = this.peekLine();
    if (!line) return;
    this.index += 1;

    const tokens = tokenizePyLine(line.text, line.line, this.diagnostics);
    if (tokens.length === 0) return;

    const first = tokens[0];
    if (first.kind === 'ident') {
      switch (first.text) {
        case 'if':
          out.push(...this.parseIf(tokens, line));
          return;
        case 'elif':
        case 'else':
          this.error(`Unexpected "${first.text}" without a matching if.`, line.line);
          this.skipSuite(line.indent);
          return;
        case 'while':
          out.push(...this.parseWhile(tokens, line));
          return;
        case 'for':
          out.push(...this.parseFor(tokens, line));
          return;
        case 'def':
          this.parseDef(tokens, line, topLevel);
          return;
        case 'async':
          this.error('Async functions are not supported.', line.line);
          this.skipSuite(line.indent);
          return;
        case 'class':
          this.error('Class definitions are not supported.', line.line);
          this.skipSuite(line.indent);
          return;
        case 'with':
          this.error('with statements are not supported.', line.line);
          this.skipSuite(line.indent);
          return;
        case 'try':
          this.error('try/except is not supported.', line.line);
          this.skipSuite(line.indent);
          return;
        case 'except':
        case 'finally':
          this.error(`${first.text} blocks are not supported.`, line.line);
          this.skipSuite(line.indent);
          return;
        case 'match':
        case 'case':
          this.error('Pattern matching is not supported.', line.line);
          this.skipSuite(line.indent);
          return;
        case 'import':
          this.handleImport(tokens, line);
          return;
        case 'from':
          this.error('from ... import is not supported.', line.line);
          return;
        default:
          break;
      }
    }

    const groups = splitTopLevel(tokens, ';');
    for (const group of groups) {
      if (group.length > 0) this.parseSimpleTokens(group, line, out);
    }
  }

  private handleImport(tokens: PyToken[], line: SourceLine): void {
    const names = tokens.slice(1);
    if (names.length === 1 && names[0].kind === 'ident' && names[0].text === 'math') {
      // `import math` is generated by the Python backend for maths helpers, so
      // it is accepted as a no-op.
      return;
    }
    this.error('Imports are not supported by the language engine.', line.line);
  }

  private skipSuite(headerIndent: number): void {
    while (this.index < this.lines.length && this.lines[this.index].indent > headerIndent) {
      this.index += 1;
    }
  }

  private parseSuite(headerIndent: number, headerLine: number): Statement[] {
    const statements: Statement[] = [];
    if (this.index >= this.lines.length || this.lines[this.index].indent <= headerIndent) {
      this.error('Expected an indented block.', headerLine);
      return statements;
    }
    const blockIndent = this.lines[this.index].indent;
    let guard = 0;
    while (this.index < this.lines.length) {
      const line = this.lines[this.index];
      if (line.indent < blockIndent) break;
      if (++guard > 100000) {
        this.error('Stopped parsing a block that did not make progress.', line.line);
        break;
      }
      if (line.indent > blockIndent) {
        this.warn('Unexpected extra indentation; parsing it at the current block level.', line.line);
      }
      const before = this.index;
      this.guardLine(() => this.parseLineInto(statements, false));
      if (this.index === before) this.index += 1;
    }
    return statements;
  }

  private parseInlineSuite(tokens: PyToken[], line: SourceLine): Statement[] {
    const statements: Statement[] = [];
    for (const group of splitTopLevel(tokens, ';')) {
      if (group.length === 0) continue;
      this.parseSimpleTokens(group, line, statements);
    }
    return statements;
  }

  private bodyAfterHeader(
    line: SourceLine,
    headerTokens: PyToken[],
    colonIndex: number,
  ): Statement[] {
    const inline = colonIndex >= 0 ? headerTokens.slice(colonIndex + 1) : [];
    if (inline.length > 0) return this.parseInlineSuite(inline, line);
    return this.parseSuite(line.indent, line.line);
  }

  private parseExpressionTokens(tokens: PyToken[], line: SourceLine): Expr | null {
    if (tokens.length === 0) return null;
    try {
      const parser = new PyExpressionParser(tokens, line.line, this.diagnostics);
      const expr = parser.parse();
      if (!parser.atEnd()) {
        this.error('Unexpected tokens after the expression.', line.line);
      }
      return expr;
    } catch (error) {
      if (error instanceof PyParseFailure) {
        this.diagnostics.push({ line: error.line, message: error.message, severity: 'error' });
      } else if (error instanceof Error) {
        this.diagnostics.push({ line: line.line, message: error.message, severity: 'error' });
      }
      return null;
    }
  }

  private parseIf(tokens: PyToken[], line: SourceLine): Statement[] {
    const colon = findTopLevelColon(tokens);
    if (colon < 0) this.error('Expected ":" at the end of the if statement.', line.line);
    const conditionTokens = tokens.slice(1, colon < 0 ? tokens.length : colon);
    const condition = this.parseExpressionTokens(conditionTokens, line) ?? { kind: 'bool', value: false, line: line.line };
    const body = this.bodyAfterHeader(line, tokens, colon);

    const branches: Array<{ condition: Expr; body: Statement[] }> = [{ condition, body }];
    let elseBody: Statement[] | null = null;

    while (this.index < this.lines.length) {
      const next = this.lines[this.index];
      if (next.indent !== line.indent) break;
      const nextTokens = tokenizePyLine(next.text, next.line, this.diagnostics);
      if (nextTokens.length === 0 || nextTokens[0].kind !== 'ident') break;

      if (nextTokens[0].text === 'elif') {
        this.index += 1;
        const nextColon = findTopLevelColon(nextTokens);
        if (nextColon < 0) this.error('Expected ":" at the end of the elif statement.', next.line);
        const branchCondition =
          this.parseExpressionTokens(nextTokens.slice(1, nextColon < 0 ? nextTokens.length : nextColon), next) ?? {
            kind: 'bool',
            value: false,
            line: next.line,
          };
        branches.push({ condition: branchCondition, body: this.bodyAfterHeader(next, nextTokens, nextColon) });
        continue;
      }
      if (nextTokens[0].text === 'else') {
        this.index += 1;
        const nextColon = findTopLevelColon(nextTokens);
        elseBody = this.bodyAfterHeader(next, nextTokens, nextColon);
        break;
      }
      break;
    }

    return [{ kind: 'if', branches, elseBody, line: line.line }];
  }

  private parseWhile(tokens: PyToken[], line: SourceLine): Statement[] {
    const colon = findTopLevelColon(tokens);
    if (colon < 0) this.error('Expected ":" at the end of the while statement.', line.line);
    const condition =
      this.parseExpressionTokens(tokens.slice(1, colon < 0 ? tokens.length : colon), line) ?? {
        kind: 'bool',
        value: false,
        line: line.line,
      };
    const body = this.bodyAfterHeader(line, tokens, colon);
    this.consumeLoopElse(line.indent);
    return [{ kind: 'while', condition, body, line: line.line }];
  }

  private consumeLoopElse(headerIndent: number): void {
    if (this.index >= this.lines.length) return;
    const next = this.lines[this.index];
    if (next.indent !== headerIndent) return;
    const tokens = tokenizePyLine(next.text, next.line, this.diagnostics);
    if (tokens.length > 0 && tokens[0].kind === 'ident' && tokens[0].text === 'else') {
      this.warn('A loop else clause is not supported; its body was skipped.', next.line);
      this.index += 1;
      this.skipSuite(headerIndent);
    }
  }

  private parseFor(tokens: PyToken[], line: SourceLine): Statement[] {
    const colon = findTopLevelColon(tokens);
    if (colon < 0) this.error('Expected ":" at the end of the for statement.', line.line);
    const headerEnd = colon < 0 ? tokens.length : colon;

    let inIndex = -1;
    let depth = 0;
    for (let i = 1; i < headerEnd; i += 1) {
      const token = tokens[i];
      if (token.kind !== 'op') {
        if (depth === 0 && token.kind === 'ident' && token.text === 'in') {
          inIndex = i;
          break;
        }
        continue;
      }
      if (token.text === '(' || token.text === '[' || token.text === '{') depth += 1;
      else if (token.text === ')' || token.text === ']' || token.text === '}') depth = Math.max(0, depth - 1);
    }

    if (inIndex < 0) {
      this.error('Expected "for <name> in range(...)".', line.line);
      if (colon >= 0) this.bodyAfterHeader(line, tokens, colon);
      else this.skipSuite(line.indent);
      return [];
    }

    const targetTokens = tokens.slice(1, inIndex);
    if (targetTokens.length !== 1 || targetTokens[0].kind !== 'ident') {
      this.error('Only a single loop variable is supported in for loops.', line.line);
      if (colon >= 0) this.bodyAfterHeader(line, tokens, colon);
      else this.skipSuite(line.indent);
      return [];
    }
    const variable = targetTokens[0].text;

    const iterTokens = tokens.slice(inIndex + 1, headerEnd);
    const isRange =
      iterTokens.length >= 3 &&
      iterTokens[0].kind === 'ident' &&
      iterTokens[0].text === 'range' &&
      iterTokens[1].kind === 'op' &&
      iterTokens[1].text === '(' &&
      findMatching(iterTokens, 1) === iterTokens.length - 1;

    if (!isRange) {
      const iterable = this.parseExpressionTokens(iterTokens, line);
      if (iterable && iterable.kind === 'var') {
        this.syntheticCounter += 1;
        const indexVariable = `__i${this.syntheticCounter}`;
        const body = this.bodyAfterHeader(line, tokens, colon);
        this.consumeLoopElse(line.indent);
        this.symbols.set(variable, 'any');
        this.symbols.set(indexVariable, 'number');
        const element: Expr = {
          kind: 'index',
          name: iterable.name,
          index: { kind: 'var', name: indexVariable, line: line.line },
          line: line.line,
        };
        const bind: Statement = {
          kind: 'declare',
          name: variable,
          varType: 'any',
          init: element,
          line: line.line,
        };
        return [
          {
            kind: 'forRange',
            variable: indexVariable,
            start: { kind: 'number', value: 0, line: line.line },
            end: {
              kind: 'call',
              name: 'len',
              args: [{ kind: 'var', name: iterable.name, line: line.line }],
              line: line.line,
            },
            step: null,
            inclusive: false,
            body: [bind, ...body],
            line: line.line,
          },
        ];
      }
      this.error('Only "for <name> in range(...)" or "for <name> in <list>" loops are supported.', line.line);
      if (colon >= 0) this.bodyAfterHeader(line, tokens, colon);
      else this.skipSuite(line.indent);
      return [];
    }

    const inner = iterTokens.slice(2, iterTokens.length - 1);
    const argGroups = splitTopLevel(inner, ',').filter((group) => group.length > 0);
    const args: Expr[] = [];
    for (const group of argGroups) {
      const arg = this.parseExpressionTokens(group, line);
      if (arg) args.push(arg);
    }

    if (args.length === 0) {
      this.error('range() requires at least one argument.', line.line);
    }

    const start: Expr = args.length >= 2 ? args[0] : { kind: 'number', value: 0, line: line.line };
    const end: Expr =
      args.length >= 2 ? args[1] : args[0] ?? { kind: 'number', value: 0, line: line.line };
    const step: Expr | null = args.length >= 3 ? args[2] : null;

    this.symbols.set(variable, 'number');
    const body = this.bodyAfterHeader(line, tokens, colon);
    this.consumeLoopElse(line.indent);

    return [{ kind: 'forRange', variable, start, end, step, inclusive: false, body, line: line.line }];
  }

  private parseDef(tokens: PyToken[], line: SourceLine, topLevel: boolean): void {
    if (!topLevel) {
      this.warn('Nested function definitions are hoisted to the top level.', line.line);
    }
    if (tokens[1]?.kind !== 'ident') {
      this.error('Expected a function name after def.', line.line);
      this.skipSuite(line.indent);
      return;
    }
    const name = tokens[1].text;
    const open = tokens.findIndex((token, index) => index > 1 && token.kind === 'op' && token.text === '(');
    if (open < 0) {
      this.error('Expected "(" after the function name.', line.line);
      this.skipSuite(line.indent);
      return;
    }
    const close = findMatching(tokens, open);
    if (close < 0) {
      this.error('Expected ")" after the parameter list.', line.line);
      this.skipSuite(line.indent);
      return;
    }

    const params: Param[] = [];
    const paramGroups = splitTopLevel(tokens.slice(open + 1, close), ',').filter((group) => group.length > 0);
    for (const group of paramGroups) {
      let cursor = 0;
      if (group[cursor].kind === 'op' && (group[cursor].text === '*' || group[cursor].text === '**')) {
        this.error('*args and **kwargs are not supported.', line.line);
        continue;
      }
      if (group[cursor].kind !== 'ident') {
        this.error('Expected a parameter name.', line.line);
        continue;
      }
      const paramName = group[cursor].text;
      cursor += 1;
      let paramType: ValueType = 'any';
      if (group[cursor]?.kind === 'op' && group[cursor].text === ':') {
        cursor += 1;
        let annotation = '';
        while (cursor < group.length && !(group[cursor].kind === 'op' && group[cursor].text === '=')) {
          annotation += group[cursor].text;
          cursor += 1;
        }
        paramType = typeFromAnnotation(annotation);
      }
      if (group[cursor]?.kind === 'op' && group[cursor].text === '=') {
        this.warn(`Default value for parameter "${paramName}" is ignored.`, line.line);
      }
      if (!params.some((param) => param.name === paramName)) params.push({ name: paramName, type: paramType });
    }

    const colon = findTopLevelColon(tokens);
    let declaredReturn: ValueType | null = null;
    const arrow = tokens.findIndex((token) => token.kind === 'op' && token.text === '->');
    if (arrow >= 0) {
      let annotation = '';
      for (let i = arrow + 1; i < (colon < 0 ? tokens.length : colon); i += 1) annotation += tokens[i].text;
      const mapped = typeFromAnnotation(annotation);
      if (mapped !== 'any') declaredReturn = mapped;
    }

    const outerSymbols = new Map(this.symbols);
    for (const param of params) this.symbols.set(param.name, param.type);

    const body = this.bodyAfterHeader(line, tokens, colon);
    const inferred = declaredReturn ?? this.inferReturn(body);
    this.functions.push({ kind: 'function', name, params, returns: inferred, body, line: line.line });
    this.functionReturns.set(name, inferred ?? 'any');

    this.symbols.clear();
    for (const [key, value] of outerSymbols) this.symbols.set(key, value);
  }

  private inferReturn(body: Statement[]): ValueType | null {
    const found: ValueType[] = [];
    const visit = (statements: Statement[]): void => {
      for (const statement of statements) {
        if (statement.kind === 'return' && statement.value) {
          const type = inferExprType(statement.value, this.symbols);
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

  /* ---------------------------------------------------------------- */
  /* Simple statements                                                */
  /* ---------------------------------------------------------------- */

  private parseSimpleTokens(tokens: PyToken[], line: SourceLine, out: Statement[]): void {
    if (tokens.length === 0) return;
    const first = tokens[0];

    if (first.kind === 'ident') {
      switch (first.text) {
        case 'return': {
          const valueTokens = tokens.slice(1);
          const value = valueTokens.length > 0 ? this.parseExpressionTokens(valueTokens, line) : null;
          out.push({ kind: 'return', value, line: line.line });
          return;
        }
        case 'break':
          out.push({ kind: 'break', line: line.line });
          return;
        case 'continue':
          out.push({ kind: 'continue', line: line.line });
          return;
        case 'pass':
          return;
        case 'raise':
        case 'assert':
        case 'yield':
        case 'global':
        case 'nonlocal':
        case 'del':
        case 'await':
          this.error(`"${first.text}" is not supported.`, line.line);
          return;
        case 'print':
          if (tokens[1]?.kind === 'op' && tokens[1].text === '(') {
            this.parsePrint(tokens, line, out);
            return;
          }
          break;
        default:
          break;
      }
    }

    // Annotated declaration without assignment: `x: int`
    if (
      tokens.length >= 3 &&
      tokens[0].kind === 'ident' &&
      tokens[1].kind === 'op' &&
      tokens[1].text === ':' &&
      findAssignmentIndices(tokens).length === 0
    ) {
      let annotation = '';
      for (let i = 2; i < tokens.length; i += 1) annotation += tokens[i].text;
      const varType = typeFromAnnotation(annotation);
      this.symbols.set(tokens[0].text, varType);
      out.push({ kind: 'declare', name: tokens[0].text, varType, init: null, line: line.line });
      return;
    }

    const assignIndices = findAssignmentIndices(tokens);
    if (assignIndices.length > 0) {
      this.parseAssignment(tokens, assignIndices, line, out);
      return;
    }

    const expr = this.parseExpressionTokens(tokens, line);
    if (expr) out.push({ kind: 'expr', expr, line: line.line });
  }

  private parseAssignment(tokens: PyToken[], assignIndices: number[], line: SourceLine, out: Statement[]): void {
    const targets: AssignTarget[] = [];
    const targetTokenGroups: PyToken[][] = [];

    // Chain assignment: a = b = 1
    let previous = 0;
    for (const equalIndex of assignIndices) {
      targetTokenGroups.push(tokens.slice(previous, equalIndex));
      previous = equalIndex + 1;
    }
    const valueTokens = tokens.slice(previous);
    const firstOp = tokens[assignIndices[0]];

    if (assignIndices.length > 1 && firstOp.text !== '=') {
      this.error('Chained augmented assignment is not supported.', line.line);
      return;
    }

    for (const group of targetTokenGroups) {
      const target = this.parseAssignTarget(group, line);
      if (target) targets.push(target);
    }
    if (targets.length === 0) return;

    const value = this.parseExpressionTokens(valueTokens, line);
    if (!value) return;

    const opToken = firstOp;
    let op: AssignOp = '=';
    if (opToken.text === '=') op = '=';
    else if (opToken.text === '+=') op = '+=';
    else if (opToken.text === '-=') op = '-=';
    else if (opToken.text === '*=') op = '*=';
    else if (opToken.text === '/=') op = '/=';
    else if (opToken.text === '%=') op = '%=';
    else {
      this.error(`Assignment operator "${opToken.text}" is not supported.`, line.line);
      op = '=';
    }

    // Annotated assignment `x: int = value` becomes a declaration.
    const annotation = this.extractAnnotation(targetTokenGroups[0]);
    if (annotation) {
      if (targets[0]?.kind !== 'variable') {
        this.error('Annotated assignments must target a plain variable.', line.line);
      } else {
        const varType = typeFromAnnotation(annotation);
        this.symbols.set(targets[0].name, varType);
        out.push({ kind: 'declare', name: targets[0].name, varType, init: value, line: line.line });
        return;
      }
    }

    if (assignIndices.length === 1 && op === '=' && targets[0]?.kind === 'variable') {
      const input = this.unwrapInput(value);
      if (input) {
        this.symbols.set(targets[0].name, input.inputType);
        out.push({
          kind: 'input',
          name: targets[0].name,
          prompt: input.prompt,
          inputType: input.inputType,
          line: line.line,
        });
        return;
      }
    }

    if (valueTokens.length > 0) {
      this.warnIfNestedInput(value, line);
    }

    for (const target of targets) {
      if (target.kind === 'variable' && op === '=') {
        const inferred = inferExprType(value, this.symbols);
        if (inferred !== 'any' || !this.symbols.has(target.name)) {
          this.symbols.set(target.name, inferred === 'any' ? 'number' : inferred);
        }
      }
      out.push({ kind: 'assign', target, op, value, line: line.line });
    }
  }

  private warnIfNestedInput(expr: Expr, line: SourceLine): void {
    let found = false;
    const visit = (node: Expr): void => {
      if (found) return;
      if (node.kind === 'call') {
        if (node.name === 'input') found = true;
        for (const arg of node.args) visit(arg);
      } else if (node.kind === 'binary') {
        visit(node.left);
        visit(node.right);
      } else if (node.kind === 'unary') {
        visit(node.operand);
      } else if (node.kind === 'index') {
        visit(node.index);
      } else if (node.kind === 'array') {
        for (const element of node.elements) visit(element);
      }
    };
    visit(expr);
    if (found) {
      this.error('input() can only be used directly on the right-hand side of an assignment.', line.line);
    }
  }

  private parseAssignTarget(tokens: PyToken[], line: SourceLine): AssignTarget | null {
    const cleaned = tokens.filter((token) => !(token.kind === 'op' && token.text === ':'));
    // Drop the annotation tokens after a colon.
    let end = cleaned.length;
    const colon = tokens.findIndex((token) => token.kind === 'op' && token.text === ':');
    if (colon >= 0) end = Math.min(end, colon);
    const effective = cleaned.slice(0, end);

    if (effective.length === 0 || effective[0].kind !== 'ident') {
      this.error('Expected a variable or array element on the left of the assignment.', line.line);
      return null;
    }

    const name = effective[0].text;
    if (effective.length === 1) {
      return { kind: 'variable', name };
    }

    if (effective[1].kind === 'op' && effective[1].text === '[') {
      const close = findMatching(effective, 1);
      if (close < 0) {
        this.error('Expected "]" in the assignment target.', line.line);
        return { kind: 'variable', name };
      }
      const indexTokens = effective.slice(2, close);
      const indexExpr = this.parseExpressionTokens(indexTokens, line) ?? { kind: 'number', value: 0, line: line.line };
      return { kind: 'index', name, index: indexExpr };
    }

    this.error('Unsupported assignment target.', line.line);
    return null;
  }

  private extractAnnotation(tokens: PyToken[]): string | null {
    const colon = tokens.findIndex((token) => token.kind === 'op' && token.text === ':');
    if (colon < 0) return null;
    let annotation = '';
    for (let i = colon + 1; i < tokens.length; i += 1) annotation += tokens[i].text;
    return annotation.length > 0 ? annotation : null;
  }

  private unwrapInput(expr: Expr): { inputType: ValueType; prompt: string | null } | null {
    const promptOf = (call: Expr): string | null => {
      if (call.kind !== 'call' || call.name !== 'input') return null;
      if (call.args.length >= 1 && call.args[0].kind === 'string') return call.args[0].value;
      return null;
    };

    if (expr.kind === 'call' && expr.name === 'input') {
      return { inputType: 'string', prompt: promptOf(expr) };
    }
    if (expr.kind === 'call' && (expr.name === 'int' || expr.name === 'float') && expr.args.length === 1) {
      const inner = expr.args[0];
      if (inner.kind === 'call' && inner.name === 'input') {
        return { inputType: 'number', prompt: promptOf(inner) };
      }
    }
    if (expr.kind === 'call' && expr.name === 'str' && expr.args.length === 1) {
      const inner = expr.args[0];
      if (inner.kind === 'call' && inner.name === 'input') {
        return { inputType: 'string', prompt: promptOf(inner) };
      }
    }
    return null;
  }

  private parsePrint(tokens: PyToken[], line: SourceLine, out: Statement[]): void {
    const open = 1;
    const close = findMatching(tokens, open);
    if (close < 0) {
      this.error('Expected ")" after print arguments.', line.line);
      return;
    }
    if (close !== tokens.length - 1) {
      this.warn('Unexpected tokens after print(...).', line.line);
    }

    const inner = tokens.slice(open + 1, close);
    const groups = splitTopLevel(inner, ',').filter((group) => group.length > 0);
    const values: Expr[] = [];
    let separator: string | null = null;
    let endText: string | null = null;

    for (const group of groups) {
      if (group[0].kind === 'ident' && group[1]?.kind === 'op' && group[1].text === '=') {
        const keyword = group[0].text;
        const value = this.parseExpressionTokens(group.slice(2), line);
        if (keyword === 'sep') {
          if (value?.kind === 'string') separator = value.value;
          else this.warn('print(sep=...) only supports string literals.', line.line);
        } else if (keyword === 'end') {
          if (value?.kind === 'string') endText = value.value;
          else this.warn('print(end=...) only supports string literals.', line.line);
        } else {
          this.warn(`print keyword argument "${keyword}" is ignored.`, line.line);
        }
        continue;
      }
      const value = this.parseExpressionTokens(group, line);
      if (value) values.push(value);
    }

    let finalValues = values;
    if (separator !== null && separator !== ' ') {
      const parts: Expr[] = [];
      values.forEach((value, index) => {
        if (index > 0) parts.push({ kind: 'string', value: separator, line: line.line });
        parts.push(this.coerceOutput(value, line));
      });
      finalValues = [buildStringConcat(parts, line.line)];
    }

    if (endText !== null && endText !== '\n') {
      this.warn('print(end=...) is not supported; output always ends with a newline.', line.line);
    }

    out.push({ kind: 'output', values: finalValues, line: line.line });
  }

  private coerceOutput(expr: Expr, line: SourceLine): Expr {
    if (expr.kind === 'string') return expr;
    if (inferExprType(expr, this.symbols) === 'string') return expr;
    return { kind: 'call', name: 'str', args: [expr], line: line.line };
  }
}

export function parsePython(source: string): ParseResult {
  try {
    const parser = new PythonParser(typeof source === 'string' ? source : '');
    return parser.parse();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown parser failure.';
    return {
      program: emptyProgram('python'),
      diagnostics: [{ line: 1, message: `Could not parse Python: ${message}`, severity: 'error' }],
    };
  }
}
