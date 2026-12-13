/**
 * Lowe CodeLab — pseudocode parser.
 *
 * Pseudocode is deliberately loose: keywords are case-insensitive, statements
 * are newline separated (a semicolon also works), wrappers such as
 * START/STOP and BEGIN/END are optional, and comments start with `//`, `#`
 * or a lone `'`.
 *
 * The parser never throws. Malformed input is recovered line by line and
 * reported through `Diagnostic[]` with 1-based line numbers.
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

type TokenKind = 'number' | 'string' | 'ident' | 'op' | 'newline' | 'eof';

interface Token {
  kind: TokenKind;
  text: string;
  /** Decoded value for number/string tokens. */
  value?: number | string;
  line: number;
  column: number;
}

const TWO_CHAR_OPS = new Set([
  '<=',
  '>=',
  '!=',
  '==',
  '<>',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '<-',
  '&&',
  '||',
]);

const SINGLE_CHAR_OPS = new Set([
  '+',
  '-',
  '*',
  '/',
  '%',
  '=',
  '<',
  '>',
  '!',
  '(',
  ')',
  '[',
  ']',
  ',',
  ':',
  '&',
  '|',
  '^',
  '~',
  '.',
]);

/** Keywords that terminate an expression / a block at statement level. */
const STATEMENT_KEYWORDS = new Set([
  'START',
  'STOP',
  'BEGIN',
  'END',
  'DECLARE',
  'SET',
  'INPUT',
  'READ',
  'GET',
  'PRINT',
  'OUTPUT',
  'DISPLAY',
  'WRITE',
  'IF',
  'THEN',
  'ELSE',
  'ELSEIF',
  'ELIF',
  'ENDIF',
  'WHILE',
  'DO',
  'ENDWHILE',
  'FOR',
  'TO',
  'UNTIL',
  'STEP',
  'NEXT',
  'ENDFOR',
  'FUNCTION',
  'ENDFUNCTION',
  'RETURN',
  'BREAK',
  'CONTINUE',
  'AS',
  'AND',
  'OR',
  'NOT',
  'MOD',
  'TRUE',
  'FALSE',
]);

const ASSIGN_OPS = new Set(['=', '<-', '+=', '-=', '*=', '/=', '%=']);

const COMPARISON_OPS = new Set(['=', '==', '!=', '<>', '<', '<=', '>', '>=']);

const BLOCK_TERMINATORS = new Set([
  'ELSE',
  'ELSEIF',
  'ELIF',
  'ENDIF',
  'ENDWHILE',
  'ENDFOR',
  'ENDFUNCTION',
  'NEXT',
  'STOP',
]);

/* ------------------------------------------------------------------ */
/* Lexer                                                              */
/* ------------------------------------------------------------------ */

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch);
}

function decodeEscape(ch: string): string {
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

function lex(source: string, diagnostics: Diagnostic[]): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  let column = 1;

  const push = (kind: TokenKind, text: string, value?: number | string): void => {
    tokens.push({ kind, text, value, line, column });
  };

  while (i < source.length) {
    const ch = source[i];

    if (ch === '\r') {
      i += 1;
      continue;
    }

    if (ch === '\n') {
      push('newline', '\n');
      i += 1;
      line += 1;
      column = 1;
      continue;
    }

    if (ch === ' ' || ch === '\t' || ch === '\f' || ch === '\v') {
      i += 1;
      column += 1;
      continue;
    }

    // Comments --------------------------------------------------------
    if (ch === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') {
        i += 1;
        column += 1;
      }
      continue;
    }
    if (ch === '#') {
      while (i < source.length && source[i] !== '\n') {
        i += 1;
        column += 1;
      }
      continue;
    }
    if (ch === "'") {
      // `'` is both a comment marker and a string delimiter. If the quote is
      // closed on the same line we treat it as a string, otherwise it starts
      // a comment (the classic BASIC-style comment).
      let j = i + 1;
      let closes = false;
      while (j < source.length && source[j] !== '\n') {
        if (source[j] === '\\') {
          j += 2;
          continue;
        }
        if (source[j] === "'") {
          closes = true;
          break;
        }
        j += 1;
      }
      if (!closes) {
        while (i < source.length && source[i] !== '\n') {
          i += 1;
          column += 1;
        }
        continue;
      }
      // fall through to string handling below
    }

    // Strings ---------------------------------------------------------
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const startLine = line;
      const startColumn = column;
      let value = '';
      let closed = false;
      i += 1;
      column += 1;
      while (i < source.length && source[i] !== '\n') {
        const cur = source[i];
        if (cur === '\\') {
          const next = source[i + 1] ?? '';
          value += decodeEscape(next);
          i += next ? 2 : 1;
          column += next ? 2 : 1;
          continue;
        }
        if (cur === quote) {
          i += 1;
          column += 1;
          closed = true;
          break;
        }
        value += cur;
        i += 1;
        column += 1;
      }
      if (!closed) {
        diagnostics.push({
          line: startLine,
          column: startColumn,
          message: 'Unterminated string literal.',
          severity: 'error',
        });
      }
      tokens.push({ kind: 'string', text: value, value, line: startLine, column: startColumn });
      continue;
    }

    // Numbers ---------------------------------------------------------
    if (isDigit(ch) || (ch === '.' && isDigit(source[i + 1] ?? ''))) {
      const startColumn = column;
      let text = '';
      if (ch === '.') {
        text = '.';
        i += 1;
        column += 1;
      }
      while (i < source.length && isDigit(source[i])) {
        text += source[i];
        i += 1;
        column += 1;
      }
      if (source[i] === '.' && isDigit(source[i + 1] ?? '')) {
        text += '.';
        i += 1;
        column += 1;
        while (i < source.length && isDigit(source[i])) {
          text += source[i];
          i += 1;
          column += 1;
        }
      }
      if (source[i] === 'e' || source[i] === 'E') {
        const save = i;
        const saveColumn = column;
        let expText = source[i];
        i += 1;
        column += 1;
        if (source[i] === '+' || source[i] === '-') {
          expText += source[i];
          i += 1;
          column += 1;
        }
        if (isDigit(source[i] ?? '')) {
          while (i < source.length && isDigit(source[i])) {
            expText += source[i];
            i += 1;
            column += 1;
          }
          text += expText;
        } else {
          i = save;
          column = saveColumn;
        }
      }
      const value = Number(text);
      tokens.push({
        kind: 'number',
        text,
        value: Number.isFinite(value) ? value : 0,
        line,
        column: startColumn,
      });
      continue;
    }

    // Identifiers / keywords -----------------------------------------
    if (isIdentStart(ch)) {
      const startColumn = column;
      let text = '';
      while (i < source.length && isIdentPart(source[i])) {
        text += source[i];
        i += 1;
        column += 1;
      }
      tokens.push({ kind: 'ident', text, line, column: startColumn });
      continue;
    }

    // Arrows / operators ----------------------------------------------
    if (ch === '←') {
      push('op', '<-');
      i += 1;
      column += 1;
      continue;
    }

    const two = source.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      push('op', two);
      i += 2;
      column += 2;
      continue;
    }

    if (ch === ';') {
      push('newline', ';');
      i += 1;
      column += 1;
      continue;
    }

    if (SINGLE_CHAR_OPS.has(ch)) {
      push('op', ch);
      i += 1;
      column += 1;
      continue;
    }

    diagnostics.push({
      line,
      column,
      message: `Unexpected character '${ch}'.`,
      severity: 'error',
    });
    i += 1;
    column += 1;
  }

  tokens.push({ kind: 'eof', text: '', line, column });
  return tokens;
}

/* ------------------------------------------------------------------ */
/* Parser                                                             */
/* ------------------------------------------------------------------ */

class ParseFailure {
  constructor(
    public readonly message: string,
    public readonly line: number,
  ) {}
}

function typeFromName(name: string): ValueType {
  switch (name.toLowerCase()) {
    case 'integer':
    case 'int':
    case 'long':
    case 'real':
    case 'float':
    case 'double':
    case 'number':
    case 'numeric':
      return 'number';
    case 'string':
    case 'text':
    case 'char':
    case 'character':
      return 'string';
    case 'boolean':
    case 'bool':
      return 'bool';
    case 'array':
    case 'list':
      return 'array';
    default:
      return 'any';
  }
}

function inferSimpleType(expr: Expr): ValueType {
  switch (expr.kind) {
    case 'number':
      return 'number';
    case 'string':
      return 'string';
    case 'bool':
      return 'bool';
    case 'array':
      return 'array';
    case 'unary':
      return expr.op === '!' ? 'bool' : 'number';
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
      if (expr.op === '+' && (inferSimpleType(expr.left) === 'string' || inferSimpleType(expr.right) === 'string')) {
        return 'string';
      }
      return 'number';
    case 'call':
      if (expr.name.toLowerCase() === 'str' || expr.name.toLowerCase() === 'chr') return 'string';
      return 'any';
    case 'index':
      return 'any';
    case 'var':
      return 'any';
  }
}

class PseudocodeParser {
  private readonly tokens: Token[];
  private pos = 0;
  private readonly diagnostics: Diagnostic[] = [];
  private readonly body: Statement[] = [];
  private readonly functions: FunctionDef[] = [];
  private readonly symbols = new Map<string, ValueType>();
  private readonly functionReturns = new Map<string, ValueType>();

  constructor(source: string) {
    this.tokens = lex(source, this.diagnostics);
  }

  parse(): ParseResult {
    if (this.tokens.length <= 1) {
      this.diagnostics.push({ line: 1, message: 'Source is empty.', severity: 'info' });
      return { program: emptyProgram('pseudocode'), diagnostics: this.diagnostics };
    }

    this.skipNewlines();
    if (this.isKeyword('START') || this.isKeyword('BEGIN')) this.advance();

    let guard = 0;
    let mainEnded = false;
    let warnedAfterStop = false;
    while (!this.eof()) {
      this.skipNewlines();
      if (this.eof()) break;
      if (++guard > 200000) {
        this.diagnostics.push({ line: this.peek().line, message: 'Parser stopped while recovering.', severity: 'error' });
        break;
      }

      const before = this.pos;

      if (this.isKeyword('STOP')) {
        this.advance();
        // STOP ends the main program, but helper functions commonly follow it.
        mainEnded = true;
        continue;
      }
      if (this.isKeyword('END') && !this.isEndIf() && !this.isEndWhile() && !this.isEndFor() && !this.isEndFunction()) {
        // Outer BEGIN/END wrapper.
        this.advance();
        mainEnded = true;
        continue;
      }

      if (this.isKeyword('FUNCTION')) {
        this.guard(() => this.parseFunction());
      } else if (this.isKeyword('BEGIN') || this.isKeyword('START')) {
        this.advance();
      } else if (mainEnded) {
        if (!warnedAfterStop) {
          warnedAfterStop = true;
          this.warn(
            'Statements after STOP were ignored. Only FUNCTION declarations may follow the main program.',
            this.peek().line,
          );
        }
        this.advance();
      } else {
        this.guard(() => {
          const statements = this.parseStatement();
          this.body.push(...statements);
        });
      }

      if (this.pos === before) this.advance();
    }

    const program: Program = { language: 'pseudocode', body: this.body, functions: this.functions };
    return { program, diagnostics: this.diagnostics };
  }

  /* ---------------------------------------------------------------- */
  /* Token helpers                                                    */
  /* ---------------------------------------------------------------- */

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private advance(): Token {
    const token = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos += 1;
    return token;
  }

  private eof(): boolean {
    return this.peek().kind === 'eof';
  }

  private isKeyword(word: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token.kind === 'ident' && token.text.toUpperCase() === word;
  }

  private matchKeyword(word: string): boolean {
    if (!this.isKeyword(word)) return false;
    this.advance();
    return true;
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

  private skipNewlines(): void {
    while (this.peek().kind === 'newline') this.advance();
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
      if (error instanceof ParseFailure) {
        this.error(error.message, error.line);
        this.syncToLineEnd();
      } else if (error instanceof Error) {
        this.error(`Internal parse error: ${error.message}`, this.peek().line);
        this.syncToLineEnd();
      } else {
        this.error('Internal parse error.', this.peek().line);
        this.syncToLineEnd();
      }
    }
  }

  private syncToLineEnd(): void {
    while (!this.eof() && this.peek().kind !== 'newline') this.advance();
    if (this.peek().kind === 'newline') this.advance();
  }

  private atStatementEnd(): boolean {
    return this.peek().kind === 'newline' || this.peek().kind === 'eof';
  }

  private atBlockBoundary(): boolean {
    const token = this.peek();
    if (token.kind === 'eof') return true;
    if (token.kind !== 'ident') return false;
    const upper = token.text.toUpperCase();
    if (BLOCK_TERMINATORS.has(upper)) return true;
    if (upper === 'END' && this.isEndIf()) return true;
    if (upper === 'END' && this.isEndWhile()) return true;
    if (upper === 'END' && this.isEndFor()) return true;
    if (upper === 'END' && this.isEndFunction()) return true;
    return false;
  }

  private isEndIf(): boolean {
    if (this.isKeyword('ENDIF')) return true;
    return this.isKeyword('END') && this.isKeyword('IF', 1);
  }

  private isEndWhile(): boolean {
    if (this.isKeyword('ENDWHILE')) return true;
    return this.isKeyword('END') && this.isKeyword('WHILE', 1);
  }

  private isEndFor(): boolean {
    if (this.isKeyword('ENDFOR')) return true;
    return this.isKeyword('END') && this.isKeyword('FOR', 1);
  }

  private isEndFunction(): boolean {
    if (this.isKeyword('ENDFUNCTION')) return true;
    return this.isKeyword('END') && this.isKeyword('FUNCTION', 1);
  }

  private consumeEndIf(): boolean {
    if (this.isKeyword('ENDIF')) {
      this.advance();
      return true;
    }
    if (this.isEndIf()) {
      this.advance();
      this.advance();
      return true;
    }
    return false;
  }

  private consumeEndWhile(): boolean {
    if (this.isKeyword('ENDWHILE')) {
      this.advance();
      return true;
    }
    if (this.isEndWhile()) {
      this.advance();
      this.advance();
      return true;
    }
    return false;
  }

  private consumeEndFor(): boolean {
    if (this.isKeyword('ENDFOR')) {
      this.advance();
      return true;
    }
    if (this.isEndFor()) {
      this.advance();
      this.advance();
      return true;
    }
    return false;
  }

  private consumeEndFunction(): boolean {
    if (this.isKeyword('ENDFUNCTION')) {
      this.advance();
      return true;
    }
    if (this.isEndFunction()) {
      this.advance();
      this.advance();
      return true;
    }
    return false;
  }

  /* ---------------------------------------------------------------- */
  /* Statements                                                       */
  /* ---------------------------------------------------------------- */

  private parseBlock(stop: () => boolean): Statement[] {
    const statements: Statement[] = [];
    let guard = 0;
    this.skipNewlines();
    while (!this.eof() && !stop()) {
      if (++guard > 100000) {
        this.error('Stopped parsing a block that did not make progress.', this.peek().line);
        break;
      }
      const before = this.pos;
      this.guard(() => {
        const parsed = this.parseStatement();
        statements.push(...parsed);
      });
      if (this.pos === before) this.advance();
      this.skipNewlines();
    }
    return statements;
  }

  private parseStatement(): Statement[] {
    const token = this.peek();
    if (token.kind === 'eof' || token.kind === 'newline') return [];

    if (token.kind === 'ident') {
      const upper = token.text.toUpperCase();
      switch (upper) {
        case 'DECLARE':
          return this.parseDeclare();
        case 'SET':
          this.advance();
          return [this.parseAssignment()];
        case 'INPUT':
        case 'READ':
        case 'GET':
          return this.parseInput();
        case 'PRINT':
        case 'OUTPUT':
        case 'DISPLAY':
        case 'WRITE':
          return this.parsePrint();
        case 'IF':
          return [this.parseIf()];
        case 'WHILE':
          return [this.parseWhile()];
        case 'FOR':
          return [this.parseFor()];
        case 'RETURN':
          return [this.parseReturn()];
        case 'BREAK':
          this.advance();
          return [{ kind: 'break', line: token.line }];
        case 'CONTINUE':
          this.advance();
          return [{ kind: 'continue', line: token.line }];
        case 'FUNCTION':
          this.error('Functions may only be declared at the top level.', token.line);
          this.skipFunction();
          return [];
        case 'ELSE':
        case 'ELSEIF':
        case 'ELIF':
          // Reached without a matching IF. Consume the keyword so that the
          // enclosing construct can recover on the next line.
          this.advance();
          if (this.isKeyword('IF')) {
            this.advance();
            this.skipToLineEnd();
          }
          this.warn('Unexpected ELSE without a matching IF.', token.line);
          return [];
        case 'ENDIF':
        case 'ENDWHILE':
        case 'ENDFOR':
        case 'ENDFUNCTION':
        case 'NEXT':
          this.warn(`Unexpected ${token.text.toUpperCase()}.`, token.line);
          this.advance();
          return [];
        case 'STOP':
        case 'START':
        case 'BEGIN':
        case 'END':
          this.advance();
          return [];
        default:
          break;
      }
    }

    if (this.looksLikeAssignment()) {
      return [this.parseAssignment()];
    }

    const expr = this.parseExpression();
    return [{ kind: 'expr', expr, line: token.line }];
  }

  private skipFunction(): void {
    this.advance(); // FUNCTION
    let depth = 1;
    while (!this.eof() && depth > 0) {
      if (this.isKeyword('FUNCTION')) depth += 1;
      if (this.isEndFunction()) {
        this.consumeEndFunction();
        depth -= 1;
        continue;
      }
      this.advance();
    }
  }

  private skipToLineEnd(): void {
    while (!this.eof() && this.peek().kind !== 'newline') this.advance();
  }

  private parseDeclare(): Statement[] {
    const start = this.advance(); // DECLARE
    const statements: Statement[] = [];
    const names: string[] = [];

    if (this.peek().kind !== 'ident') {
      throw new ParseFailure('Expected a variable name after DECLARE.', start.line);
    }

    names.push(this.advance().text);
    while (this.matchOp(',')) {
      if (this.peek().kind !== 'ident') {
        this.error('Expected a variable name after ",".', this.peek().line);
        break;
      }
      names.push(this.advance().text);
    }

    let explicitType: ValueType | null = null;
    if (this.matchKeyword('AS')) {
      const typeToken = this.peek();
      if (typeToken.kind === 'ident') {
        this.advance();
        explicitType = typeFromName(typeToken.text);
        // Tolerate `AS ARRAY OF INTEGER` and similar descriptions.
        if (explicitType === 'array' && this.isKeyword('OF')) {
          this.advance();
          if (this.peek().kind === 'ident') this.advance();
        }
      } else {
        this.error('Expected a type name after AS.', typeToken.line);
      }
    }

    let init: Expr | null = null;
    if (this.isOp('=') || this.isOp('<-')) {
      this.advance();
      init = this.parseExpression();
    }

    for (let index = 0; index < names.length; index += 1) {
      const name = names[index];
      const ownInit = index === 0 ? init : null;
      let varType: ValueType = explicitType ?? 'any';
      if (varType === 'any' && ownInit) varType = inferSimpleType(ownInit);
      if (varType === 'any') varType = 'number';
      this.symbols.set(name, varType);
      statements.push({ kind: 'declare', name, varType, init: ownInit, line: start.line });
    }

    return statements;
  }

  private parseAssignment(): Statement {
    const start = this.peek();
    const nameToken = this.peek();
    if (nameToken.kind !== 'ident') {
      throw new ParseFailure('Expected a variable name on the left of the assignment.', start.line);
    }
    this.advance();
    const name = nameToken.text;

    let target: AssignTarget = { kind: 'variable', name };
    if (this.matchOp('[')) {
      const index = this.parseExpression();
      if (!this.matchOp(']')) this.error('Expected "]" after the array index.', this.peek().line);
      target = { kind: 'index', name, index };
    }

    const opToken = this.peek();
    if (opToken.kind !== 'op' || !ASSIGN_OPS.has(opToken.text)) {
      throw new ParseFailure(`Expected an assignment operator after "${name}".`, opToken.line);
    }
    this.advance();
    const op: AssignOp = (opToken.text === '<-' ? '=' : opToken.text) as AssignOp;

    const value = this.parseExpression();

    if (target.kind === 'variable') {
      if (op === '=' && (!this.symbols.has(name) || this.symbols.get(name) === 'any')) {
        this.symbols.set(name, inferSimpleType(value));
      } else if (!this.symbols.has(name)) {
        this.symbols.set(name, 'number');
      }
    } else if (!this.symbols.has(name)) {
      this.symbols.set(name, 'array');
    }

    return { kind: 'assign', target, op, value, line: start.line };
  }

  private parseInput(): Statement[] {
    const start = this.advance(); // INPUT / READ / GET
    let prompt: string | null = null;

    if (this.peek().kind === 'string') {
      prompt = String(this.advance().value ?? '');
      this.matchOp(',');
    }

    const names: string[] = [];
    if (this.peek().kind === 'ident') {
      names.push(this.advance().text);
      while (this.matchOp(',')) {
        if (this.peek().kind !== 'ident') {
          this.error('Expected a variable name after "," in INPUT.', this.peek().line);
          break;
        }
        names.push(this.advance().text);
      }
    } else {
      throw new ParseFailure('Expected a variable name after INPUT.', start.line);
    }

    const statements: Statement[] = [];
    for (const name of names) {
      const known = this.symbols.get(name);
      const inputType: ValueType = known === 'string' || known === 'bool' ? known : 'number';
      this.symbols.set(name, inputType);
      statements.push({ kind: 'input', name, prompt, inputType, line: start.line });
    }
    return statements;
  }

  private startsExpression(token: Token): boolean {
    if (token.kind === 'number' || token.kind === 'string') return true;
    if (token.kind === 'op') {
      return token.text === '(' || token.text === '[' || token.text === '-' || token.text === '!' || token.text === '+';
    }
    if (token.kind === 'ident') {
      const upper = token.text.toUpperCase();
      if (upper === 'TRUE' || upper === 'FALSE') return true;
      if (STATEMENT_KEYWORDS.has(upper)) return false;
      return true;
    }
    return false;
  }

  private parsePrint(): Statement[] {
    const start = this.advance(); // PRINT etc.
    const values: Expr[] = [];

    while (!this.atStatementEnd() && !this.atBlockBoundary()) {
      if (this.matchOp(',')) {
        // tolerate a leading/double comma
        continue;
      }
      if (!this.startsExpression(this.peek())) break;
      const before = this.pos;
      values.push(this.parseExpression());
      if (this.pos === before) break;
      if (this.matchOp(',')) continue;
      if (!this.startsExpression(this.peek())) break;
    }

    if (values.length === 0) {
      this.warn('PRINT has no values.', start.line);
    }

    return [{ kind: 'output', values, line: start.line }];
  }

  private safeCondition(fallbackLine: number): Expr {
    try {
      return this.parseExpression();
    } catch (error) {
      if (error instanceof ParseFailure) {
        this.error(error.message, error.line);
      } else {
        this.error('Could not parse the condition.', fallbackLine);
      }
      return { kind: 'bool', value: false, line: fallbackLine };
    }
  }

  private parseIf(): Statement {
    const start = this.advance(); // IF
    const branches: Array<{ condition: Expr; body: Statement[] }> = [];

    const firstCondition = this.safeCondition(start.line);
    this.matchKeyword('THEN');
    const firstBody = this.parseBlock(() => this.atBlockBoundary());
    branches.push({ condition: firstCondition, body: firstBody });

    let elseBody: Statement[] | null = null;

    // ELSE IF / ELIF chains.
    for (;;) {
      this.skipNewlines();
      if (this.isKeyword('ELSE')) {
        this.advance();
        if (this.isKeyword('IF')) {
          this.advance();
          const condition = this.safeCondition(this.peek().line);
          this.matchKeyword('THEN');
          const body = this.parseBlock(() => this.atBlockBoundary());
          branches.push({ condition, body });
          continue;
        }
        elseBody = this.parseBlock(() => this.isEndIf());
        break;
      }
      if (this.isKeyword('ELSEIF') || this.isKeyword('ELIF')) {
        this.advance();
        const condition = this.safeCondition(this.peek().line);
        this.matchKeyword('THEN');
        const body = this.parseBlock(() => this.atBlockBoundary());
        branches.push({ condition, body });
        continue;
      }
      break;
    }

    this.skipNewlines();
    if (!this.consumeEndIf()) {
      this.error('Missing ENDIF for this IF statement.', start.line);
    }

    return { kind: 'if', branches, elseBody, line: start.line };
  }

  private parseWhile(): Statement {
    const start = this.advance(); // WHILE
    const condition = this.safeCondition(start.line);
    this.matchKeyword('DO');
    const body = this.parseBlock(() => this.atBlockBoundary() || this.isEndWhile());
    this.skipNewlines();
    if (!this.consumeEndWhile()) {
      this.error('Missing ENDWHILE for this WHILE loop.', start.line);
    }
    return { kind: 'while', condition, body, line: start.line };
  }

  private parseFor(): Statement {
    const start = this.advance(); // FOR
    const variableToken = this.peek();
    if (variableToken.kind !== 'ident') {
      throw new ParseFailure('Expected a loop variable after FOR.', start.line);
    }
    this.advance();
    const variable = variableToken.text;

    if (!this.matchOp('=') && !this.matchKeyword('FROM')) {
      this.error('Expected "=" or FROM after the FOR loop variable.', this.peek().line);
    }

    const startExpr = this.safeCondition(start.line);

    if (this.isKeyword('TO') || this.isKeyword('UNTIL')) {
      this.advance();
    } else {
      this.error('Expected TO in this FOR loop.', this.peek().line);
    }
    const endExpr = this.safeCondition(start.line);

    let step: Expr | null = null;
    if (this.matchKeyword('STEP')) {
      step = this.safeCondition(start.line);
    }

    this.matchKeyword('DO');
    this.symbols.set(variable, 'number');

    const body = this.parseBlock(() => this.atBlockBoundary() || this.isEndFor() || this.isKeyword('NEXT'));
    this.skipNewlines();

    if (this.isKeyword('NEXT')) {
      this.advance();
      if (this.peek().kind === 'ident') this.advance();
    } else if (!this.consumeEndFor()) {
      this.error('Missing ENDFOR (or NEXT) for this FOR loop.', start.line);
    }

    return { kind: 'forRange', variable, start: startExpr, end: endExpr, step, inclusive: true, body, line: start.line };
  }

  private parseReturn(): Statement {
    const start = this.advance(); // RETURN
    if (this.atStatementEnd() || this.atBlockBoundary()) {
      return { kind: 'return', value: null, line: start.line };
    }
    if (!this.startsExpression(this.peek())) {
      return { kind: 'return', value: null, line: start.line };
    }
    const value = this.parseExpression();
    return { kind: 'return', value, line: start.line };
  }

  private parseFunction(): void {
    const start = this.advance(); // FUNCTION
    const nameToken = this.peek();
    if (nameToken.kind !== 'ident') {
      throw new ParseFailure('Expected a function name after FUNCTION.', start.line);
    }
    this.advance();
    const name = nameToken.text;

    const params: Param[] = [];
    if (this.matchOp('(')) {
      if (!this.isOp(')')) {
        for (;;) {
          const paramToken = this.peek();
          if (paramToken.kind !== 'ident') {
            this.error('Expected a parameter name.', paramToken.line);
            break;
          }
          this.advance();
          let paramType: ValueType = 'any';
          if (this.matchKeyword('AS')) {
            const typeToken = this.peek();
            if (typeToken.kind === 'ident') {
              this.advance();
              paramType = typeFromName(typeToken.text);
            }
          }
          params.push({ name: paramToken.text, type: paramType });
          if (!this.matchOp(',')) break;
        }
      }
      if (!this.matchOp(')')) this.error('Expected ")" after the parameter list.', this.peek().line);
    } else {
      this.warn('Function declaration has no parameter list.', start.line);
    }

    let declaredReturn: ValueType | null = null;
    if (this.matchKeyword('AS')) {
      const typeToken = this.peek();
      if (typeToken.kind === 'ident') {
        this.advance();
        const mapped = typeFromName(typeToken.text);
        if (mapped !== 'any') declaredReturn = mapped;
      }
    }

    const previousSymbols = new Map(this.symbols);
    for (const param of params) this.symbols.set(param.name, param.type);
    this.functionReturns.set(name, 'any');

    const body = this.parseBlock(() => this.atBlockBoundary() || this.isEndFunction());
    this.skipNewlines();
    if (!this.consumeEndFunction()) {
      this.error('Missing ENDFUNCTION for this function.', start.line);
    }

    const inferred = declaredReturn ?? this.inferReturn(body);
    this.functions.push({ kind: 'function', name, params, returns: inferred, body, line: start.line });
    this.functionReturns.set(name, inferred ?? 'any');
    this.symbols.clear();
    for (const [key, value] of previousSymbols) this.symbols.set(key, value);
  }

  private inferReturn(body: Statement[]): ValueType | null {
    const found: ValueType[] = [];
    const visit = (statements: Statement[]): void => {
      for (const statement of statements) {
        switch (statement.kind) {
          case 'return':
            if (statement.value) {
              const inferred = inferSimpleType(statement.value);
              if (inferred !== 'any') found.push(inferred);
            }
            break;
          case 'if':
            for (const branch of statement.branches) visit(branch.body);
            if (statement.elseBody) visit(statement.elseBody);
            break;
          case 'while':
          case 'forRange':
          case 'forC':
            visit(statement.body);
            break;
          default:
            break;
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
  /* Expressions                                                      */
  /* ---------------------------------------------------------------- */

  private parseExpression(): Expr {
    return this.parseOr();
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.isKeyword('OR') || this.isOp('||')) {
      const token = this.advance();
      const right = this.parseAnd();
      left = { kind: 'binary', op: '||', left, right, line: token.line };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseNot();
    while (this.isKeyword('AND') || this.isOp('&&')) {
      const token = this.advance();
      const right = this.parseNot();
      left = { kind: 'binary', op: '&&', left, right, line: token.line };
    }
    return left;
  }

  private parseNot(): Expr {
    if (this.isKeyword('NOT') || this.isOp('!')) {
      const token = this.advance();
      const operand = this.parseNot();
      return { kind: 'unary', op: '!', operand, line: token.line };
    }
    return this.parseComparison();
  }

  private parseComparison(): Expr {
    let left = this.parseAdditive();
    while (true) {
      const token = this.peek();
      let op: '==' | '!=' | '<' | '<=' | '>' | '>=' | null = null;
      if (token.kind === 'op' && COMPARISON_OPS.has(token.text)) {
        if (token.text === '=' || token.text === '==') op = '==';
        else if (token.text === '!=' || token.text === '<>') op = '!=';
        else op = token.text as '<' | '<=' | '>' | '>=';
      }
      if (!op) break;
      this.advance();
      const right = this.parseAdditive();
      left = { kind: 'binary', op, left, right, line: token.line };
    }
    return left;
  }

  private parseAdditive(): Expr {
    let left = this.parseMultiplicative();
    while (this.isOp('+') || this.isOp('-')) {
      const token = this.advance();
      const op = token.text as '+' | '-';
      const right = this.parseMultiplicative();
      left = { kind: 'binary', op, left, right, line: token.line };
    }
    return left;
  }

  private parseMultiplicative(): Expr {
    let left = this.parseUnary();
    while (this.isOp('*') || this.isOp('/') || this.isOp('%') || this.isKeyword('MOD')) {
      const token = this.advance();
      const op = token.text === '*' || token.text === '/' ? token.text : '%';
      const right = this.parseUnary();
      left = { kind: 'binary', op: op as '*' | '/' | '%', left, right, line: token.line };
    }
    return left;
  }

  private parseUnary(): Expr {
    if (this.isOp('-') || this.isOp('+')) {
      const token = this.advance();
      const operand = this.parseUnary();
      if (token.text === '+') return operand;
      return { kind: 'unary', op: '-', operand, line: token.line };
    }
    if (this.isOp('!') || this.isKeyword('NOT')) {
      const token = this.advance();
      const operand = this.parseUnary();
      return { kind: 'unary', op: '!', operand, line: token.line };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (this.isOp('[')) {
      const bracket = this.advance();
      const index = this.parseExpression();
      if (!this.matchOp(']')) this.error('Expected "]" after the array index.', this.peek().line);
      if (expr.kind === 'var') {
        expr = { kind: 'index', name: expr.name, index, line: bracket.line };
      } else {
        this.error('Only simple variables can be indexed.', bracket.line);
        expr = { kind: 'index', name: '<expr>', index, line: bracket.line };
      }
    }
    return expr;
  }

  private parsePrimary(): Expr {
    const token = this.peek();

    if (token.kind === 'number') {
      this.advance();
      return { kind: 'number', value: Number(token.value ?? 0), line: token.line };
    }

    if (token.kind === 'string') {
      this.advance();
      return { kind: 'string', value: String(token.value ?? ''), line: token.line };
    }

    if (token.kind === 'ident') {
      const upper = token.text.toUpperCase();
      if (upper === 'TRUE' || upper === 'FALSE') {
        this.advance();
        return { kind: 'bool', value: upper === 'TRUE', line: token.line };
      }

      if (STATEMENT_KEYWORDS.has(upper) && upper !== 'TRUE' && upper !== 'FALSE') {
        throw new ParseFailure(`Expected an expression but found "${token.text}".`, token.line);
      }

      this.advance();
      if (this.matchOp('(')) {
        const args: Expr[] = [];
        if (!this.isOp(')')) {
          for (;;) {
            args.push(this.parseExpression());
            if (!this.matchOp(',')) break;
          }
        }
        if (!this.matchOp(')')) this.error('Expected ")" after the function arguments.', this.peek().line);
        return { kind: 'call', name: token.text, args, line: token.line };
      }
      return { kind: 'var', name: token.text, line: token.line };
    }

    if (this.matchOp('(')) {
      const expr = this.parseExpression();
      if (!this.matchOp(')')) this.error('Expected ")".', this.peek().line);
      return expr;
    }

    if (this.matchOp('[')) {
      const elements: Expr[] = [];
      if (!this.isOp(']')) {
        for (;;) {
          elements.push(this.parseExpression());
          if (!this.matchOp(',')) break;
          if (this.isOp(']')) break;
        }
      }
      if (!this.matchOp(']')) this.error('Expected "]" after the array literal.', this.peek().line);
      return { kind: 'array', elements, line: token.line };
    }

    throw new ParseFailure(`Expected an expression but found "${token.text || 'end of line'}".`, token.line);
  }

  /* ---------------------------------------------------------------- */
  /* Heuristics                                                       */
  /* ---------------------------------------------------------------- */

  private looksLikeAssignment(): boolean {
    if (this.peek().kind !== 'ident') return false;
    let j = this.pos + 1;
    if (this.tokens[j]?.kind === 'op' && this.tokens[j].text === '[') {
      let depth = 0;
      for (; j < this.tokens.length; j += 1) {
        const token = this.tokens[j];
        if (token.kind === 'op' && token.text === '[') depth += 1;
        else if (token.kind === 'op' && token.text === ']') {
          depth -= 1;
          if (depth === 0) {
            j += 1;
            break;
          }
        } else if (token.kind === 'newline' || token.kind === 'eof') {
          return false;
        }
      }
    }
    const candidate = this.tokens[j];
    return candidate !== undefined && candidate.kind === 'op' && ASSIGN_OPS.has(candidate.text);
  }
}

export function parsePseudocode(source: string): ParseResult {
  try {
    const parser = new PseudocodeParser(typeof source === 'string' ? source : '');
    return parser.parse();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown parser failure.';
    return {
      program: emptyProgram('pseudocode'),
      diagnostics: [{ line: 1, message: `Could not parse pseudocode: ${message}`, severity: 'error' }],
    };
  }
}
