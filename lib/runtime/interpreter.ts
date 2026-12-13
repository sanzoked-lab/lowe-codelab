/**
 * Lowe CodeLab — safe pseudo-code interpreter.
 *
 * Executes the shared IR (`lib/lang/ast.ts`) with no `eval`, no `Function`
 * constructor, no DOM and no network access. Every executed statement emits a
 * deep, immutable snapshot so the Logic Visualizer can scrub through a run.
 */

import type {
  AssignOp,
  BinaryOp,
  Expr,
  FunctionDef,
  Program,
  Statement,
  ValueType,
} from '@/lib/lang/ast';
import type {
  CellValue,
  RunOptions,
  RunResult,
  StepKind,
  TraceStep,
} from './types';

/* ------------------------------------------------------------------ */
/* Internal control-flow signals                                       */
/* ------------------------------------------------------------------ */

interface ErrorContext {
  variables: Record<string, CellValue>;
  output: string[];
  callStack: string[];
  depth: number;
}

class RuntimeFailure extends Error {
  readonly line: number;
  context: ErrorContext | null = null;

  constructor(message: string, line: number) {
    super(message);
    this.name = 'RuntimeFailure';
    this.line = line;
  }
}

class ReturnSignal {
  constructor(readonly value: CellValue) {}
}

class BreakSignal {
  constructor(readonly line: number) {}
}

class ContinueSignal {
  constructor(readonly line: number) {}
}

/* ------------------------------------------------------------------ */
/* Values                                                              */
/* ------------------------------------------------------------------ */

type Scope = {
  vars: Map<string, CellValue>;
  parent: Scope | null;
};

type Frame = {
  name: string;
  scope: Scope;
};

type CaptureMode = 'all' | 'changes';

interface State {
  globals: Scope;
  frames: Frame[];
  functionMap: Map<string, FunctionDef>;
  steps: TraceStep[];
  output: string[];
  inputs: string[];
  inputIndex: number;
  maxSteps: number;
  stepsExecuted: number;
  capture: CaptureMode;
  lastLine: number;
  lastDepth: number;
  lastKept: TraceStep | null;
}

const DEFAULT_MAX_STEPS = 10_000;
const MAX_CALL_DEPTH = 100;

function cloneValue(value: CellValue): CellValue {
  return Array.isArray(value) ? value.map(cloneValue) : value;
}

function cloneRecord(vars: Map<string, CellValue>): Record<string, CellValue> {
  const out: Record<string, CellValue> = {};
  vars.forEach((value, name) => {
    out[name] = cloneValue(value);
  });
  return out;
}

/** Python-ish clean number rendering (no `.0`, no `-0`). */
function formatNumber(value: number): string {
  if (Number.isNaN(value)) return 'NaN';
  if (!Number.isFinite(value)) return value > 0 ? 'Infinity' : '-Infinity';
  if (Object.is(value, -0)) return '0';
  if (Number.isInteger(value)) return String(value);
  const clean = Number.parseFloat(value.toPrecision(12));
  if (Object.is(clean, -0)) return '0';
  return String(clean);
}

function formatValue(value: CellValue): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `[${value.map(formatValue).join(', ')}]`;
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return value;
}

function truthy(value: CellValue): boolean {
  if (value === null) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') return value !== '';
  return value;
}

function describeType(value: CellValue): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  return 'string';
}

function normalizeNumber(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function numericLike(value: CellValue): number | null {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function deepEqualCell(left: CellValue, right: CellValue): boolean {
  if (Array.isArray(left)) {
    if (!Array.isArray(right) || left.length !== right.length) return false;
    return left.every((item, index) => deepEqualCell(item, right[index]));
  }
  if (Array.isArray(right)) return false;
  return left === right;
}

function cellEqual(left: CellValue, right: CellValue): boolean {
  if (left === null || right === null) return left === null && right === null;
  if (Array.isArray(left) || Array.isArray(right)) {
    return deepEqualCell(left, right);
  }
  if (typeof left === 'string' && typeof right === 'string') {
    return left === right;
  }
  if (typeof left === 'boolean' && typeof right === 'boolean') {
    return left === right;
  }
  if (typeof left === 'number' && typeof right === 'number') {
    return left === right;
  }
  if (typeof left === 'boolean' && typeof right === 'number') {
    return (left ? 1 : 0) === right;
  }
  if (typeof left === 'number' && typeof right === 'boolean') {
    return left === (right ? 1 : 0);
  }
  if (typeof left === 'number' && typeof right === 'string') {
    const parsed = numericLike(right);
    return parsed !== null && left === parsed;
  }
  if (typeof left === 'string' && typeof right === 'number') {
    const parsed = numericLike(left);
    return parsed !== null && parsed === right;
  }
  if (typeof left === 'boolean' && typeof right === 'string') {
    return (left ? 'true' : 'false') === right.trim().toLowerCase();
  }
  if (typeof left === 'string' && typeof right === 'boolean') {
    return left.trim().toLowerCase() === (right ? 'true' : 'false');
  }
  return false;
}

function compareCells(left: CellValue, right: CellValue): number {
  if (typeof left === 'string' && typeof right === 'string') {
    return left < right ? -1 : left > right ? 1 : 0;
  }
  const leftNumber = numericLike(left);
  const rightNumber = numericLike(right);
  if (leftNumber !== null && rightNumber !== null) {
    return leftNumber < rightNumber ? -1 : leftNumber > rightNumber ? 1 : 0;
  }
  const leftText = formatValue(left);
  const rightText = formatValue(right);
  return leftText < rightText ? -1 : leftText > rightText ? 1 : 0;
}

/* ------------------------------------------------------------------ */
/* Expression rendering (trace descriptions)                           */
/* ------------------------------------------------------------------ */

const BINARY_PRECEDENCE: Record<BinaryOp, number> = {
  '||': 1,
  '&&': 2,
  '==': 3,
  '!=': 3,
  '<': 4,
  '<=': 4,
  '>': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
};

function renderExpr(expr: Expr, parentPrecedence = 0): string {
  switch (expr.kind) {
    case 'number':
      return formatNumber(expr.value);
    case 'string':
      return JSON.stringify(expr.value);
    case 'bool':
      return expr.value ? 'true' : 'false';
    case 'var':
      return expr.name;
    case 'binary': {
      const precedence = BINARY_PRECEDENCE[expr.op];
      const left = renderExpr(expr.left, precedence);
      const right = renderExpr(expr.right, precedence + 1);
      const text = `${left} ${expr.op} ${right}`;
      return precedence < parentPrecedence ? `(${text})` : text;
    }
    case 'unary': {
      const operand = renderExpr(expr.operand, 7);
      const text = `${expr.op}${operand}`;
      return parentPrecedence > 7 ? `(${text})` : text;
    }
    case 'call':
      return `${expr.name}(${expr.args.map((arg) => renderExpr(arg)).join(', ')})`;
    case 'index':
      return `${expr.name}[${renderExpr(expr.index)}]`;
    case 'array':
      return `[${expr.elements.map((element) => renderExpr(element)).join(', ')}]`;
  }
}

function renderTarget(target: { kind: 'variable'; name: string } | {
  kind: 'index';
  name: string;
  index: Expr;
}): string {
  if (target.kind === 'variable') return target.name;
  return `${target.name}[${renderExpr(target.index)}]`;
}

/* ------------------------------------------------------------------ */
/* Scopes                                                              */
/* ------------------------------------------------------------------ */

function createScope(parent: Scope | null): Scope {
  return { vars: new Map(), parent };
}

function currentScope(state: State): Scope {
  return state.frames.length > 0
    ? state.frames[state.frames.length - 1].scope
    : state.globals;
}

function findScope(scope: Scope, name: string): Scope | null {
  let cursor: Scope | null = scope;
  while (cursor) {
    if (cursor.vars.has(name)) return cursor;
    cursor = cursor.parent;
  }
  return null;
}

function getVariable(state: State, name: string, line: number): CellValue {
  const scope = findScope(currentScope(state), name);
  if (!scope) {
    throw new RuntimeFailure(`Variable "${name}" is not defined`, line);
  }
  return scope.vars.get(name) as CellValue;
}

/**
 * Assign to the nearest existing binding, or create the variable in the
 * current scope when it is undeclared (pseudocode style).
 */
function setVariable(state: State, name: string, value: CellValue): void {
  const found = findScope(currentScope(state), name);
  (found ?? currentScope(state)).vars.set(name, value);
}

function defineVariable(state: State, name: string, value: CellValue): void {
  currentScope(state).vars.set(name, value);
}

function snapshotVariables(state: State): Record<string, CellValue> {
  const out = cloneRecord(state.globals.vars);
  for (const frame of state.frames) {
    frame.scope.vars.forEach((value, name) => {
      out[name] = cloneValue(value);
    });
  }
  return out;
}

function callStackOf(state: State): string[] {
  return state.frames.map((frame) => frame.name);
}

/* ------------------------------------------------------------------ */
/* Steps                                                               */
/* ------------------------------------------------------------------ */

function sameVariables(
  left: Record<string, CellValue>,
  right: Record<string, CellValue>,
): boolean {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(right, key) &&
      deepEqualCell(left[key], right[key]),
  );
}

function sameStrings(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
}

function pushStep(
  state: State,
  kind: StepKind,
  line: number,
  description: string,
  depth: number,
  force: boolean,
  context?: ErrorContext,
): void {
  const variables = context ? context.variables : snapshotVariables(state);
  const output = context ? context.output.slice() : state.output.slice();
  const callStack = context ? [...context.callStack] : callStackOf(state);
  const stepDepth = context ? context.depth : depth;
  if (
    !force &&
    state.capture === 'changes' &&
    state.lastKept !== null &&
    sameVariables(state.lastKept.variables, variables) &&
    sameStrings(state.lastKept.output, output)
  ) {
    return;
  }
  const step: TraceStep = {
    index: state.steps.length,
    line,
    kind,
    description,
    variables,
    output,
    callStack,
    depth: stepDepth,
  };
  state.steps.push(step);
  state.lastKept = step;
}

function emit(
  state: State,
  kind: StepKind,
  line: number,
  description: string,
  depth: number,
): void {
  state.stepsExecuted += 1;
  state.lastLine = line;
  state.lastDepth = depth;
  pushStep(state, kind, line, description, depth, false);
}

function pushTerminalStep(
  state: State,
  kind: 'error' | 'done',
  line: number,
  description: string,
  depth: number,
  context?: ErrorContext,
): void {
  pushStep(state, kind, line, description, depth, true, context);
}

/* ------------------------------------------------------------------ */
/* Numeric helpers                                                     */
/* ------------------------------------------------------------------ */

function toNumber(value: CellValue, context: string, line: number): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed !== '') {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) return parsed;
    }
    throw new RuntimeFailure(
      `${context} expects a number, received the string ${JSON.stringify(value)}`,
      line,
    );
  }
  throw new RuntimeFailure(
    `${context} expects a number, received ${describeType(value)}`,
    line,
  );
}

function toIndex(value: CellValue, line: number): number {
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) {
      throw new RuntimeFailure(
        `Index must be an integer, received ${formatNumber(value)}`,
        line,
      );
    }
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed !== '' && Number.isInteger(Number(trimmed))) {
      return Number(trimmed);
    }
  }
  throw new RuntimeFailure(
    `Index must be an integer, received ${formatValue(value)}`,
    line,
  );
}

function arityError(
  name: string,
  expected: number | number[],
  received: number,
  line: number,
): never {
  const expectedText = Array.isArray(expected) ? expected.join(' or ') : String(expected);
  const plural = expectedText === '1' ? 'argument' : 'arguments';
  throw new RuntimeFailure(
    `${name} expects ${expectedText} ${plural}, received ${received}`,
    line,
  );
}

/* ------------------------------------------------------------------ */
/* Operators                                                           */
/* ------------------------------------------------------------------ */

function applyBinary(
  op: BinaryOp,
  left: CellValue,
  right: CellValue,
  line: number,
): CellValue {
  switch (op) {
    case '+': {
      if (typeof left === 'string' || typeof right === 'string') {
        return `${formatValue(left)}${formatValue(right)}`;
      }
      const a = toNumber(left, 'Operator "+"', line);
      const b = toNumber(right, 'Operator "+"', line);
      return normalizeNumber(a + b);
    }
    case '-': {
      const a = toNumber(left, 'Operator "-"', line);
      const b = toNumber(right, 'Operator "-"', line);
      return normalizeNumber(a - b);
    }
    case '*': {
      const a = toNumber(left, 'Operator "*"', line);
      const b = toNumber(right, 'Operator "*"', line);
      return normalizeNumber(a * b);
    }
    case '/': {
      const a = toNumber(left, 'Operator "/"', line);
      const b = toNumber(right, 'Operator "/"', line);
      if (b === 0) throw new RuntimeFailure('Division by zero', line);
      return normalizeNumber(a / b);
    }
    case '%': {
      const a = toNumber(left, 'Operator "%"', line);
      const b = toNumber(right, 'Operator "%"', line);
      if (b === 0) throw new RuntimeFailure('Modulo by zero', line);
      return normalizeNumber(((a % b) + b) % b);
    }
    case '==':
      return cellEqual(left, right);
    case '!=':
      return !cellEqual(left, right);
    case '<':
      return compareCells(left, right) < 0;
    case '<=':
      return compareCells(left, right) <= 0;
    case '>':
      return compareCells(left, right) > 0;
    case '>=':
      return compareCells(left, right) >= 0;
    case '&&':
      return truthy(left) && truthy(right);
    case '||':
      return truthy(left) || truthy(right);
  }
}

function applyCompound(
  op: AssignOp,
  current: CellValue,
  incoming: CellValue,
  line: number,
): CellValue {
  switch (op) {
    case '=':
      return incoming;
    case '+=':
      return applyBinary('+', current, incoming, line);
    case '-=':
      return applyBinary('-', current, incoming, line);
    case '*=':
      return applyBinary('*', current, incoming, line);
    case '/=':
      return applyBinary('/', current, incoming, line);
    case '%=':
      return applyBinary('%', current, incoming, line);
  }
}

/* ------------------------------------------------------------------ */
/* Builtins                                                            */
/* ------------------------------------------------------------------ */

const BUILTIN_NAMES = new Set([
  'len',
  'str',
  'int',
  'float',
  'abs',
  'sqrt',
  'pow',
  'min',
  'max',
  'round',
  'floor',
  'ceil',
]);

function callBuiltin(
  name: string,
  args: CellValue[],
  line: number,
): { handled: boolean; value: CellValue } {
  if (!BUILTIN_NAMES.has(name)) return { handled: false, value: null };

  switch (name) {
    case 'len': {
      if (args.length !== 1) arityError('len', 1, args.length, line);
      const value = args[0];
      if (Array.isArray(value)) return { handled: true, value: value.length };
      if (typeof value === 'string') return { handled: true, value: value.length };
      throw new RuntimeFailure(
        `len expects an array or a string, received ${describeType(value)}`,
        line,
      );
    }
    case 'str':
      if (args.length !== 1) arityError('str', 1, args.length, line);
      return { handled: true, value: formatValue(args[0]) };
    case 'int': {
      if (args.length !== 1) arityError('int', 1, args.length, line);
      const numeric = numericLike(args[0]);
      if (numeric === null) {
        throw new RuntimeFailure(
          `int could not convert ${JSON.stringify(formatValue(args[0]))} to a number`,
          line,
        );
      }
      return { handled: true, value: normalizeNumber(Math.trunc(numeric)) };
    }
    case 'float': {
      if (args.length !== 1) arityError('float', 1, args.length, line);
      const numeric = numericLike(args[0]);
      if (numeric === null) {
        throw new RuntimeFailure(
          `float could not convert ${JSON.stringify(formatValue(args[0]))} to a number`,
          line,
        );
      }
      return { handled: true, value: normalizeNumber(numeric) };
    }
    case 'abs': {
      if (args.length !== 1) arityError('abs', 1, args.length, line);
      return {
        handled: true,
        value: normalizeNumber(Math.abs(toNumber(args[0], 'abs', line))),
      };
    }
    case 'sqrt': {
      if (args.length !== 1) arityError('sqrt', 1, args.length, line);
      const numeric = toNumber(args[0], 'sqrt', line);
      if (numeric < 0) {
        throw new RuntimeFailure(
          `sqrt received a negative number (${formatNumber(numeric)})`,
          line,
        );
      }
      return { handled: true, value: normalizeNumber(Math.sqrt(numeric)) };
    }
    case 'pow': {
      if (args.length !== 2) arityError('pow', 2, args.length, line);
      const base = toNumber(args[0], 'pow', line);
      const exponent = toNumber(args[1], 'pow', line);
      return {
        handled: true,
        value: normalizeNumber(Math.pow(base, exponent)),
      };
    }
    case 'min':
    case 'max': {
      const values =
        args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
      if (values.length === 0) {
        arityError(name, 1, 0, line);
      }
      const numbers = values.map((value) => toNumber(value, name, line));
      const result =
        name === 'min'
          ? Math.min(...numbers)
          : Math.max(...numbers);
      return { handled: true, value: normalizeNumber(result) };
    }
    case 'round': {
      if (args.length !== 1 && args.length !== 2) {
        arityError('round', [1, 2], args.length, line);
      }
      const numeric = toNumber(args[0], 'round', line);
      const decimals = args.length === 2 ? toNumber(args[1], 'round', line) : 0;
      if (!Number.isInteger(decimals) || decimals < 0) {
        throw new RuntimeFailure(
          `round expects a non-negative integer number of decimals, received ${formatNumber(decimals)}`,
          line,
        );
      }
      const factor = Math.pow(10, decimals);
      return {
        handled: true,
        value: normalizeNumber(Math.round(numeric * factor) / factor),
      };
    }
    case 'floor': {
      if (args.length !== 1) arityError('floor', 1, args.length, line);
      return {
        handled: true,
        value: normalizeNumber(Math.floor(toNumber(args[0], 'floor', line))),
      };
    }
    case 'ceil': {
      if (args.length !== 1) arityError('ceil', 1, args.length, line);
      return {
        handled: true,
        value: normalizeNumber(Math.ceil(toNumber(args[0], 'ceil', line))),
      };
    }
    default:
      return { handled: false, value: null };
  }
}

/* ------------------------------------------------------------------ */
/* Expression evaluation                                               */
/* ------------------------------------------------------------------ */

function readIndex(
  state: State,
  name: string,
  indexExpr: Expr,
  line: number,
): CellValue {
  const container = getVariable(state, name, line);
  const index = toIndex(evalExpr(state, indexExpr), line);
  if (Array.isArray(container)) {
    if (index < 0 || index >= container.length) {
      throw new RuntimeFailure(
        `Index ${index} is out of range for array "${name}" (length ${container.length})`,
        line,
      );
    }
    return container[index];
  }
  if (typeof container === 'string') {
    if (index < 0 || index >= container.length) {
      throw new RuntimeFailure(
        `Index ${index} is out of range for string "${name}" (length ${container.length})`,
        line,
      );
    }
    return container[index];
  }
  throw new RuntimeFailure(
    `Cannot index ${describeType(container)} "${name}"`,
    line,
  );
}

function callFunction(
  state: State,
  name: string,
  args: CellValue[],
  line: number,
): CellValue {
  const builtin = callBuiltin(name, args, line);
  if (builtin.handled) return builtin.value;

  const definition = state.functionMap.get(name);
  if (!definition) {
    throw new RuntimeFailure(`Unknown function "${name}"`, line);
  }
  if (state.frames.length >= MAX_CALL_DEPTH) {
    throw new RuntimeFailure(
      `Maximum call depth of ${MAX_CALL_DEPTH} exceeded while calling "${name}"`,
      line,
    );
  }
  if (definition.params.length !== args.length) {
    throw new RuntimeFailure(
      `Function "${name}" expects ${definition.params.length} argument${
        definition.params.length === 1 ? '' : 's'
      }, received ${args.length}`,
      line,
    );
  }

  const scope = createScope(state.globals);
  definition.params.forEach((param, index) => {
    scope.vars.set(param.name, args[index]);
  });

  state.frames.push({ name, scope });
  try {
    execBlock(state, definition.body, state.frames.length);
    return null;
  } catch (error) {
    if (error instanceof RuntimeFailure && error.context === null) {
      error.context = {
        variables: snapshotVariables(state),
        output: state.output.slice(),
        callStack: callStackOf(state),
        depth: state.frames.length,
      };
    }
    if (error instanceof ReturnSignal) return error.value;
    if (error instanceof BreakSignal) {
      throw new RuntimeFailure('BREAK is only allowed inside a loop', error.line);
    }
    if (error instanceof ContinueSignal) {
      throw new RuntimeFailure(
        'CONTINUE is only allowed inside a loop',
        error.line,
      );
    }
    throw error;
  } finally {
    state.frames.pop();
  }
}

function evalExpr(state: State, expr: Expr): CellValue {
  switch (expr.kind) {
    case 'number':
      return expr.value;
    case 'string':
      return expr.value;
    case 'bool':
      return expr.value;
    case 'var':
      return getVariable(state, expr.name, expr.line);
    case 'array':
      return expr.elements.map((element) => evalExpr(state, element));
    case 'index':
      return readIndex(state, expr.name, expr.index, expr.line);
    case 'unary': {
      const operand = evalExpr(state, expr.operand);
      if (expr.op === '!') return !truthy(operand);
      return normalizeNumber(toNumber(operand, 'Unary "-"', expr.line) * -1);
    }
    case 'binary': {
      if (expr.op === '&&') {
        if (!truthy(evalExpr(state, expr.left))) return false;
        return truthy(evalExpr(state, expr.right));
      }
      if (expr.op === '||') {
        if (truthy(evalExpr(state, expr.left))) return true;
        return truthy(evalExpr(state, expr.right));
      }
      const left = evalExpr(state, expr.left);
      const right = evalExpr(state, expr.right);
      return applyBinary(expr.op, left, right, expr.line);
    }
    case 'call': {
      const args = expr.args.map((arg) => evalExpr(state, arg));
      return callFunction(state, expr.name, args, expr.line);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Statement descriptions                                              */
/* ------------------------------------------------------------------ */

function declareDescription(name: string, init: Expr | null, value: CellValue): string {
  const target = init
    ? `DECLARE ${name} = ${renderExpr(init)}`
    : `DECLARE ${name}`;
  return `${target}  →  ${formatValue(value)}`;
}

function assignDescription(
  target: { kind: 'variable'; name: string } | {
    kind: 'index';
    name: string;
    index: Expr;
  },
  op: AssignOp,
  value: Expr,
  result: CellValue,
): string {
  const text = `${renderTarget(target)} ${op} ${renderExpr(value)}`;
  return `${text}  →  ${formatValue(result)}`;
}

function inputDescription(
  name: string,
  prompt: string | null,
  value: CellValue,
): string {
  const promptText = prompt ? ` (${prompt})` : '';
  return `INPUT ${name}${promptText}  →  ${formatValue(value)}`;
}

function outputDescription(values: Expr[], line: string): string {
  const text = values.length > 0
    ? `PRINT ${values.map((value) => renderExpr(value)).join(', ')}`
    : 'PRINT';
  return `${text}  →  ${line}`;
}

function returnDescription(value: Expr | null, result: CellValue): string {
  const text = value ? `RETURN ${renderExpr(value)}` : 'RETURN';
  return `${text}  →  ${formatValue(result)}`;
}

function exprDescription(expr: Expr, result: CellValue): string {
  if (expr.kind === 'call') {
    return `CALL ${renderExpr(expr)}  →  ${formatValue(result)}`;
  }
  return `${renderExpr(expr)}  →  ${formatValue(result)}`;
}

function inlineStatement(statement: Statement): string {
  switch (statement.kind) {
    case 'assign':
      return `${renderTarget(statement.target)} ${statement.op} ${renderExpr(statement.value)}`;
    case 'declare':
      return statement.init
        ? `${statement.name} = ${renderExpr(statement.init)}`
        : `DECLARE ${statement.name}`;
    case 'expr':
      return renderExpr(statement.expr);
    case 'return':
      return statement.value
        ? `RETURN ${renderExpr(statement.value)}`
        : 'RETURN';
    default:
      return 'step';
  }
}

function forRangeDescription(
  variable: string,
  start: number,
  end: number,
  step: number,
  inclusive: boolean,
  iteration: number,
): string {
  const bound = inclusive ? 'TO' : 'TO <';
  const stepText = step === 1 ? '' : ` STEP ${formatNumber(step)}`;
  return `FOR ${variable} = ${formatNumber(start)} ${bound} ${formatNumber(end)}${stepText} (iteration ${iteration})`;
}

function forCDescription(statement: Statement & { kind: 'forC' }, iteration: number): string {
  const parts: string[] = [];
  if (statement.init) parts.push(inlineStatement(statement.init));
  if (statement.condition) parts.push(renderExpr(statement.condition));
  if (statement.update) parts.push(inlineStatement(statement.update));
  if (parts.length === 0) parts.push('');
  return `FOR (${parts.join('; ')}) (iteration ${iteration})`;
}

/* ------------------------------------------------------------------ */
/* Statement execution                                                 */
/* ------------------------------------------------------------------ */

function checkBudget(state: State, line: number): void {
  if (state.stepsExecuted >= state.maxSteps) {
    throw new RuntimeFailure(
      `Execution stopped after ${state.maxSteps} steps — possible infinite loop.`,
      line,
    );
  }
}

function defaultValueForType(varType: ValueType): CellValue {
  switch (varType) {
    case 'number':
      return 0;
    case 'string':
      return '';
    case 'bool':
      return false;
    case 'array':
      return [];
    case 'any':
    default:
      return 0;
  }
}

function runIfStatement(
  state: State,
  statement: Statement & { kind: 'if' },
  depth: number,
): void {
  const parts: string[] = [];
  let chosen: Statement[] | null = null;

  for (let index = 0; index < statement.branches.length; index += 1) {
    const branch = statement.branches[index];
    const result = truthy(evalExpr(state, branch.condition));
    parts.push(
      `${index === 0 ? 'IF' : 'ELSE IF'} ${renderExpr(branch.condition)} → ${result}`,
    );
    if (result) {
      chosen = branch.body;
      break;
    }
  }

  if (chosen === null && statement.elseBody !== null) {
    parts.push('ELSE');
    chosen = statement.elseBody;
  }

  const description = parts.length > 0 ? parts.join(', ') : 'IF → false';
  emit(state, 'condition', statement.line, description, depth);

  if (chosen !== null) {
    execBlock(state, chosen, depth + 1);
  }
}

function runWhileStatement(
  state: State,
  statement: Statement & { kind: 'while' },
  depth: number,
): void {
  for (;;) {
    checkBudget(state, statement.line);
    const passes = truthy(evalExpr(state, statement.condition));
    emit(
      state,
      'loop',
      statement.line,
      `WHILE ${renderExpr(statement.condition)} → ${passes}`,
      depth,
    );
    if (!passes) return;
    try {
      execBlock(state, statement.body, depth + 1);
    } catch (error) {
      if (error instanceof BreakSignal) return;
      if (error instanceof ContinueSignal) continue;
      throw error;
    }
  }
}

function runForRangeStatement(
  state: State,
  statement: Statement & { kind: 'forRange' },
  depth: number,
): void {
  const start = toNumber(evalExpr(state, statement.start), 'FOR start', statement.line);
  const end = toNumber(evalExpr(state, statement.end), 'FOR end', statement.line);
  const step = statement.step
    ? toNumber(evalExpr(state, statement.step), 'FOR step', statement.line)
    : 1;

  if (step === 0) {
    throw new RuntimeFailure('FOR loop step cannot be 0', statement.line);
  }

  const inRange = (value: number): boolean => {
    if (step > 0) {
      return statement.inclusive ? value <= end : value < end;
    }
    return statement.inclusive ? value >= end : value > end;
  };

  let value = start;
  let iteration = 0;

  for (;;) {
    // The counter is live before the first test, like a classic `for` loop,
    // so the terminal value is visible after the loop finishes.
    defineVariable(state, statement.variable, normalizeNumber(value));
    if (!inRange(value)) return;

    checkBudget(state, statement.line);
    iteration += 1;
    emit(
      state,
      'loop',
      statement.line,
      forRangeDescription(
        statement.variable,
        start,
        end,
        step,
        statement.inclusive,
        iteration,
      ),
      depth,
    );
    try {
      execBlock(state, statement.body, depth + 1);
    } catch (error) {
      if (error instanceof BreakSignal) return;
      if (!(error instanceof ContinueSignal)) throw error;
    }
    value = normalizeNumber(value + step);
  }
}

function runForCStatement(
  state: State,
  statement: Statement & { kind: 'forC' },
  depth: number,
): void {
  if (statement.init) execStatement(state, statement.init, depth);

  let iteration = 0;
  for (;;) {
    checkBudget(state, statement.line);
    const passes = statement.condition
      ? truthy(evalExpr(state, statement.condition))
      : true;
    iteration += 1;
    emit(
      state,
      'loop',
      statement.line,
      forCDescription(statement, iteration),
      depth,
    );
    if (!passes) return;

    let broke = false;
    try {
      execBlock(state, statement.body, depth + 1);
    } catch (error) {
      if (error instanceof BreakSignal) {
        broke = true;
      } else if (!(error instanceof ContinueSignal)) {
        throw error;
      }
    }
    if (broke) return;
    if (statement.update) execStatement(state, statement.update, depth);
  }
}

function runAssignStatement(
  state: State,
  statement: Statement & { kind: 'assign' },
  depth: number,
): void {
  const target = statement.target;

  if (target.kind === 'variable') {
    let result: CellValue;
    if (statement.op === '=') {
      result = evalExpr(state, statement.value);
    } else {
      const current = getVariable(state, target.name, statement.line);
      const incoming = evalExpr(state, statement.value);
      result = applyCompound(statement.op, current, incoming, statement.line);
    }
    setVariable(state, target.name, result);
    emit(
      state,
      'assign',
      statement.line,
      assignDescription(target, statement.op, statement.value, result),
      depth,
    );
    return;
  }

  const container = getVariable(state, target.name, statement.line);
  const index = toIndex(evalExpr(state, target.index), statement.line);

  if (typeof container === 'string') {
    throw new RuntimeFailure(
      `Cannot assign to an index of string "${target.name}" — strings are immutable`,
      statement.line,
    );
  }
  if (!Array.isArray(container)) {
    throw new RuntimeFailure(
      `Cannot assign to an index of ${describeType(container)} "${target.name}"`,
      statement.line,
    );
  }
  if (index < 0 || index >= container.length) {
    throw new RuntimeFailure(
      `Index ${index} is out of range for array "${target.name}" (length ${container.length})`,
      statement.line,
    );
  }

  let result: CellValue;
  if (statement.op === '=') {
    result = evalExpr(state, statement.value);
  } else {
    const incoming = evalExpr(state, statement.value);
    result = applyCompound(
      statement.op,
      container[index],
      incoming,
      statement.line,
    );
  }
  container[index] = result;
  emit(
    state,
    'assign',
    statement.line,
    assignDescription(target, statement.op, statement.value, result),
    depth,
  );
}

function execStatement(state: State, statement: Statement, depth: number): void {
  checkBudget(state, statement.line);
  state.lastLine = statement.line;

  switch (statement.kind) {
    case 'declare': {
      const value = statement.init
        ? evalExpr(state, statement.init)
        : defaultValueForType(statement.varType);
      defineVariable(state, statement.name, value);
      emit(
        state,
        'declare',
        statement.line,
        declareDescription(statement.name, statement.init, value),
        depth,
      );
      return;
    }
    case 'assign':
      runAssignStatement(state, statement, depth);
      return;
    case 'input': {
      if (state.inputIndex >= state.inputs.length) {
        throw new RuntimeFailure(
          `Program asked for more inputs than were supplied (INPUT ${statement.name} needs input #${state.inputIndex + 1})`,
          statement.line,
        );
      }
      const raw = state.inputs[state.inputIndex];
      state.inputIndex += 1;
      let value: CellValue;
      if (statement.inputType === 'number') {
        const trimmed = raw.trim();
        const parsed = trimmed === '' ? Number.NaN : Number(trimmed);
        if (!Number.isFinite(parsed)) {
          throw new RuntimeFailure(
            `Expected a number for INPUT ${statement.name} but received ${JSON.stringify(raw)}`,
            statement.line,
          );
        }
        value = parsed;
      } else {
        value = raw;
      }
      setVariable(state, statement.name, value);
      emit(
        state,
        'input',
        statement.line,
        inputDescription(statement.name, statement.prompt, value),
        depth,
      );
      return;
    }
    case 'output': {
      const rendered = statement.values
        .map((value) => formatValue(evalExpr(state, value)))
        .join(' ');
      state.output.push(rendered);
      emit(
        state,
        'output',
        statement.line,
        outputDescription(statement.values, rendered),
        depth,
      );
      return;
    }
    case 'if':
      runIfStatement(state, statement, depth);
      return;
    case 'while':
      runWhileStatement(state, statement, depth);
      return;
    case 'forRange':
      runForRangeStatement(state, statement, depth);
      return;
    case 'forC':
      runForCStatement(state, statement, depth);
      return;
    case 'return': {
      const value = statement.value ? evalExpr(state, statement.value) : null;
      emit(
        state,
        'return',
        statement.line,
        returnDescription(statement.value, value),
        depth,
      );
      throw new ReturnSignal(value);
    }
    case 'break':
      emit(state, 'statement', statement.line, 'BREAK', depth);
      throw new BreakSignal(statement.line);
    case 'continue':
      emit(state, 'statement', statement.line, 'CONTINUE', depth);
      throw new ContinueSignal(statement.line);
    case 'expr': {
      const value = evalExpr(state, statement.expr);
      emit(
        state,
        statement.expr.kind === 'call' ? 'call' : 'statement',
        statement.line,
        exprDescription(statement.expr, value),
        depth,
      );
      return;
    }
  }
}

function execBlock(state: State, statements: Statement[], depth: number): void {
  for (const statement of statements) {
    execStatement(state, statement, depth);
  }
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export function runProgram(
  program: Program,
  options: RunOptions = {},
): RunResult {
  const functionMap = new Map<string, FunctionDef>();
  for (const definition of program.functions) {
    functionMap.set(definition.name, definition);
  }

  const state: State = {
    globals: createScope(null),
    frames: [],
    functionMap,
    steps: [],
    output: [],
    inputs: options.inputs ? [...options.inputs] : [],
    inputIndex: 0,
    maxSteps:
      typeof options.maxSteps === 'number' && Number.isFinite(options.maxSteps)
        ? Math.max(0, Math.floor(options.maxSteps))
        : DEFAULT_MAX_STEPS,
    stepsExecuted: 0,
    capture: options.capture === 'changes' ? 'changes' : 'all',
    lastLine: 1,
    lastDepth: 0,
    lastKept: null,
  };

  let error: string | null = null;
  let errorLine: number | null = null;
  let errorContext: ErrorContext | null = null;

  try {
    execBlock(state, program.body, 0);
  } catch (thrown) {
    if (thrown instanceof RuntimeFailure) {
      error = thrown.message;
      errorLine = thrown.line;
      errorContext = thrown.context;
    } else if (thrown instanceof ReturnSignal) {
      // A top-level RETURN ends the program; C's `return 0;` in main lowers to
      // exactly this after parsing, and it must not be treated as an error.
    } else if (thrown instanceof BreakSignal) {
      error = 'BREAK is only allowed inside a loop';
      errorLine = thrown.line;
    } else if (thrown instanceof ContinueSignal) {
      error = 'CONTINUE is only allowed inside a loop';
      errorLine = thrown.line;
    } else if (thrown instanceof Error) {
      error = thrown.message;
      errorLine = state.lastLine;
    } else {
      error = String(thrown);
      errorLine = state.lastLine;
    }
  }

  if (error !== null) {
    pushTerminalStep(
      state,
      'error',
      errorLine ?? state.lastLine,
      error,
      state.lastDepth,
      errorContext ?? undefined,
    );
  } else {
    pushTerminalStep(state, 'done', state.lastLine, 'Program finished', 0);
  }

  return {
    ok: error === null,
    output: state.output.slice(),
    variables: cloneRecord(state.globals.vars),
    steps: state.steps,
    error,
    errorLine,
    stepsExecuted: state.stepsExecuted,
  };
}
