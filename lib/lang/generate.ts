/**
 * Lowe CodeLab — code generators.
 *
 * Turns the shared IR (`Program`) into readable pseudocode, Python, C or C++.
 * The generators are conservative: whenever a construct cannot be lowered
 * faithfully they emit a diagnostic (warning or error) instead of silently
 * producing broken code.
 */

import type {
  AssignOp,
  AssignTarget,
  Diagnostic,
  Expr,
  FunctionDef,
  GenerateResult,
  Language,
  Program,
  Statement,
  ValueType,
} from './ast';

/* ------------------------------------------------------------------ */
/* Type inference                                                     */
/* ------------------------------------------------------------------ */

const MATH_FUNCTIONS = new Set([
  'sqrt',
  'floor',
  'ceil',
  'fabs',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'log',
  'log10',
  'exp',
  'round',
  'pow',
  'fmin',
  'fmax',
]);

const BUILTIN_NAMES = new Set([
  'str',
  'chr',
  'pow',
  'sqrt',
  'floor',
  'ceil',
  'fabs',
  'abs',
  'round',
  'sin',
  'cos',
  'tan',
  'log',
  'exp',
  'min',
  'max',
  'int',
  'float',
  'bool',
  'len',
  'input',
]);

interface TypeContext {
  env: Map<string, ValueType>;
  arrayElem: Map<string, ValueType>;
  functions: Map<string, FunctionDef>;
  returns: Map<string, ValueType | null>;
  resolve: (name: string) => FunctionDef | null;
}

function resolveFunction(name: string, functions: Map<string, FunctionDef>): FunctionDef | null {
  const direct = functions.get(name);
  if (direct) return direct;
  const lower = name.toLowerCase();
  for (const [key, value] of functions) {
    if (key.toLowerCase() === lower) return value;
  }
  return null;
}

function inferExprType(expr: Expr, ctx: TypeContext): ValueType {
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
      return ctx.env.get(expr.name) ?? 'any';
    case 'unary':
      return expr.op === '!' ? 'bool' : 'number';
    case 'index':
      return ctx.arrayElem.get(expr.name) ?? 'number';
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
      if (expr.op === '+' && (inferExprType(expr.left, ctx) === 'string' || inferExprType(expr.right, ctx) === 'string')) {
        return 'string';
      }
      return 'number';
    }
    case 'call': {
      const lower = expr.name.toLowerCase();
      if (lower === 'str' || lower === 'chr') return 'string';
      if (lower === 'input') return 'string';
      if (lower === 'bool') return 'bool';
      if (lower === 'int' || lower === 'float' || lower === 'len') return 'number';
      const fn = resolveFunction(expr.name, ctx.functions);
      if (fn) {
        const ret = ctx.returns.get(fn.name);
        return ret ?? 'number';
      }
      return 'number';
    }
  }
}

function inferArrayElement(expr: Expr, ctx: TypeContext): ValueType {
  if (expr.kind === 'array') {
    const first = expr.elements[0];
    if (!first) return 'number';
    const type = inferExprType(first, ctx);
    return type === 'any' ? 'number' : type;
  }
  return 'number';
}

function collectEnv(
  statements: Statement[],
  env: Map<string, ValueType>,
  arrayElem: Map<string, ValueType>,
  ctx: TypeContext,
): void {
  for (const statement of statements) {
    switch (statement.kind) {
      case 'declare': {
        let type = statement.varType;
        if ((type === 'any' || type === 'array') && statement.init) {
          const inferred = inferExprType(statement.init, ctx);
          if (type === 'any') type = inferred === 'any' ? inferArrayElement(statement.init, ctx) : inferred;
          if (statement.init.kind === 'array') arrayElem.set(statement.name, inferArrayElement(statement.init, ctx));
        }
        if (type === 'any') type = 'number';
        env.set(statement.name, type);
        break;
      }
      case 'assign': {
        if (statement.target.kind === 'variable') {
          const name = statement.target.name;
          const existing = env.get(name);
          if (!existing || existing === 'any') {
            const inferred = inferExprType(statement.value, ctx);
            env.set(name, inferred === 'any' ? 'number' : inferred);
          }
          if (statement.value.kind === 'array' && !arrayElem.has(name)) {
            arrayElem.set(name, inferArrayElement(statement.value, ctx));
          }
        } else {
          const name = statement.target.name;
          if (!env.has(name)) env.set(name, 'array');
          if (!arrayElem.has(name)) {
            const inferred = inferExprType(statement.value, ctx);
            arrayElem.set(name, inferred === 'any' ? 'number' : inferred);
          }
        }
        break;
      }
      case 'input':
        env.set(statement.name, statement.inputType === 'string' || statement.inputType === 'bool' ? statement.inputType : 'number');
        break;
      case 'if':
        for (const branch of statement.branches) collectEnv(branch.body, env, arrayElem, ctx);
        if (statement.elseBody) collectEnv(statement.elseBody, env, arrayElem, ctx);
        break;
      case 'while':
        collectEnv(statement.body, env, arrayElem, ctx);
        break;
      case 'forRange':
        env.set(statement.variable, 'number');
        collectEnv(statement.body, env, arrayElem, ctx);
        break;
      case 'forC':
        if (statement.init) collectEnv([statement.init], env, arrayElem, ctx);
        if (statement.update) collectEnv([statement.update], env, arrayElem, ctx);
        collectEnv(statement.body, env, arrayElem, ctx);
        break;
      default:
        break;
    }
  }
}

function collectReturnTypes(statements: Statement[], ctx: TypeContext, found: ValueType[]): void {
  for (const statement of statements) {
    switch (statement.kind) {
      case 'return':
        if (statement.value) {
          const type = inferExprType(statement.value, ctx);
          if (type !== 'any') found.push(type);
        }
        break;
      case 'if':
        for (const branch of statement.branches) collectReturnTypes(branch.body, ctx, found);
        if (statement.elseBody) collectReturnTypes(statement.elseBody, ctx, found);
        break;
      case 'while':
      case 'forRange':
      case 'forC':
        collectReturnTypes(statement.body, ctx, found);
        break;
      default:
        break;
    }
  }
}

interface ProgramInfo {
  functions: Map<string, FunctionDef>;
  returns: Map<string, ValueType | null>;
  mainEnv: Map<string, ValueType>;
  mainArrayElem: Map<string, ValueType>;
  functionEnv: Map<string, { env: Map<string, ValueType>; arrayElem: Map<string, ValueType> }>;
}

function computeProgramInfo(program: Program): ProgramInfo {
  const functions = new Map<string, FunctionDef>();
  for (const fn of program.functions) functions.set(fn.name, fn);

  const returns = new Map<string, ValueType | null>();
  for (const fn of program.functions) returns.set(fn.name, fn.returns ?? null);

  const blankCtx: TypeContext = { env: new Map(), arrayElem: new Map(), functions, returns, resolve: (name) => resolveFunction(name, functions) };

  // A few fixed-point passes let functions call each other (including
  // recursion) with the best available return type information.
  for (let pass = 0; pass < 3; pass += 1) {
    for (const fn of program.functions) {
      const env = new Map<string, ValueType>();
      for (const param of fn.params) env.set(param.name, param.type === 'any' ? 'number' : param.type);
      const arrayElem = new Map<string, ValueType>();
      const ctx: TypeContext = { env, arrayElem, functions, returns, resolve: (name) => resolveFunction(name, functions) };
      collectEnv(fn.body, env, arrayElem, ctx);

      const declared = fn.returns;
      if (declared && declared !== 'any') {
        returns.set(fn.name, declared);
        continue;
      }
      const found: ValueType[] = [];
      collectReturnTypes(fn.body, ctx, found);
      let result: ValueType | null = null;
      if (found.includes('string')) result = 'string';
      else if (found.includes('bool')) result = 'bool';
      else if (found.includes('array')) result = 'array';
      else if (found.includes('number')) result = 'number';
      returns.set(fn.name, result);
    }
  }

  const mainEnv = new Map<string, ValueType>();
  const mainArrayElem = new Map<string, ValueType>();
  const mainCtx: TypeContext = {
    env: mainEnv,
    arrayElem: mainArrayElem,
    functions,
    returns,
    resolve: (name) => resolveFunction(name, functions),
  };
  collectEnv(program.body, mainEnv, mainArrayElem, mainCtx);

  const functionEnv = new Map<string, { env: Map<string, ValueType>; arrayElem: Map<string, ValueType> }>();
  for (const fn of program.functions) {
    const env = new Map<string, ValueType>();
    for (const param of fn.params) env.set(param.name, param.type === 'any' ? 'number' : param.type);
    const arrayElem = new Map<string, ValueType>();
    const ctx: TypeContext = { env, arrayElem, functions, returns, resolve: (name) => resolveFunction(name, functions) };
    collectEnv(fn.body, env, arrayElem, ctx);
    functionEnv.set(fn.name, { env, arrayElem });
  }

  return { functions, returns, mainEnv, mainArrayElem, functionEnv };
}

/* ------------------------------------------------------------------ */
/* Shared rendering helpers                                           */
/* ------------------------------------------------------------------ */

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) {
    if (Number.isNaN(value)) return '0';
    return value > 0 ? '1e308' : '-1e308';
  }
  if (Object.is(value, -0)) return '0';
  return String(value);
}

function escapeCString(value: string): string {
  let out = '"';
  for (const ch of value) {
    switch (ch) {
      case '\\':
        out += '\\\\';
        break;
      case '"':
        out += '\\"';
        break;
      case '\n':
        out += '\\n';
        break;
      case '\t':
        out += '\\t';
        break;
      case '\r':
        out += '\\r';
        break;
      default: {
        const code = ch.codePointAt(0) ?? 0;
        if (code < 32) out += `\\x${code.toString(16).padStart(2, '0')}`;
        else out += ch;
      }
    }
  }
  return out + '"';
}

function escapeFormatText(value: string): string {
  let out = '';
  for (const ch of value) {
    switch (ch) {
      case '%':
        out += '%%';
        break;
      case '\\':
        out += '\\\\';
        break;
      case '"':
        out += '\\"';
        break;
      case '\n':
        out += '\\n';
        break;
      case '\t':
        out += '\\t';
        break;
      case '\r':
        out += '\\r';
        break;
      default:
        out += ch;
    }
  }
  return out;
}

function escapePyString(value: string): string {
  return escapeCString(value);
}

function isNegativeStep(step: Expr | null): boolean {
  if (!step) return false;
  if (step.kind === 'number') return step.value < 0;
  if (step.kind === 'unary' && step.op === '-' && step.operand.kind === 'number') return true;
  return false;
}

function containsContinue(statements: Statement[]): boolean {
  for (const statement of statements) {
    if (statement.kind === 'continue') return true;
    if (statement.kind === 'if') {
      for (const branch of statement.branches) if (containsContinue(branch.body)) return true;
      if (statement.elseBody && containsContinue(statement.elseBody)) return true;
    } else if (statement.kind === 'while' || statement.kind === 'forRange' || statement.kind === 'forC') {
      if (containsContinue(statement.body)) return true;
    }
  }
  return false;
}

function collectExplicit(statements: Statement[], result = new Map<string, ValueType>()): Map<string, ValueType> {
  for (const statement of statements) {
    if (statement.kind === 'declare') {
      result.set(statement.name, statement.varType);
    } else if (statement.kind === 'if') {
      for (const branch of statement.branches) collectExplicit(branch.body, result);
      if (statement.elseBody) collectExplicit(statement.elseBody, result);
    } else if (statement.kind === 'while' || statement.kind === 'forRange' || statement.kind === 'forC') {
      collectExplicit(statement.body, result);
      if (statement.kind === 'forC') {
        if (statement.init) collectExplicit([statement.init], result);
        if (statement.update) collectExplicit([statement.update], result);
      }
    }
  }
  return result;
}

function collectFirstArrayAssignments(
  statements: Statement[],
  explicit: Map<string, ValueType>,
  env: Map<string, ValueType>,
  result = new Set<string>(),
  assigned = new Set<string>(),
): Set<string> {
  for (const statement of statements) {
    if (statement.kind === 'assign' && statement.target.kind === 'variable' && statement.op === '=') {
      const name = statement.target.name;
      if (!explicit.has(name) && !assigned.has(name) && statement.value.kind === 'array' && env.get(name) === 'array') {
        result.add(name);
      }
      assigned.add(name);
    } else if (statement.kind === 'if') {
      for (const branch of statement.branches) collectFirstArrayAssignments(branch.body, explicit, env, result, assigned);
      if (statement.elseBody) collectFirstArrayAssignments(statement.elseBody, explicit, env, result, assigned);
    } else if (statement.kind === 'while') {
      collectFirstArrayAssignments(statement.body, explicit, env, result, assigned);
    } else if (statement.kind === 'forRange') {
      collectFirstArrayAssignments(statement.body, explicit, env, result, assigned);
    } else if (statement.kind === 'forC') {
      if (statement.init) collectFirstArrayAssignments([statement.init], explicit, env, result, assigned);
      if (statement.update) collectFirstArrayAssignments([statement.update], explicit, env, result, assigned);
      collectFirstArrayAssignments(statement.body, explicit, env, result, assigned);
    }
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Generator                                                          */
/* ------------------------------------------------------------------ */

interface CScope {
  env: Map<string, ValueType>;
  arrayElem: Map<string, ValueType>;
  explicit: Map<string, ValueType>;
  params: Set<string>;
  declared: Set<string>;
  hoist: string[];
  indent: string;
  inFunction: boolean;
  isMain: boolean;
  returnType: ValueType | null;
  functionName: string | null;
}

interface BaseScope {
  env: Map<string, ValueType>;
  arrayElem: Map<string, ValueType>;
  indent: string;
  inFunction: boolean;
  isMain: boolean;
  functionName: string | null;
  returnType: ValueType | null;
}

const C_INDENT = '    ';
const PY_INDENT = '    ';
const PSEUDO_INDENT = '  ';

class Generator {
  private readonly diagnostics: Diagnostic[] = [];
  private readonly info: ProgramInfo;
  private readonly target: Language;
  private needsCppStringHelper = false;
  private needsPythonMath = false;
  private needsPython = false;

  constructor(
    private readonly program: Program,
    target: Language,
  ) {
    this.target = target;
    this.info = computeProgramInfo(program);
  }

  generate(): GenerateResult {
    let code = '';
    try {
      switch (this.target) {
        case 'pseudocode':
          code = this.generatePseudocode();
          break;
        case 'python':
          code = this.generatePython();
          break;
        case 'c':
        case 'cpp':
          code = this.generateC(this.target);
          break;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown generation failure.';
      this.diagnostics.push({ line: 1, message: `Generation failed: ${message}`, severity: 'error' });
      code = this.emptyCode();
    }
    return { code, diagnostics: this.diagnostics };
  }

  private emptyCode(): string {
    switch (this.target) {
      case 'pseudocode':
        return '// Generated by Lowe CodeLab\nSTART\nSTOP\n';
      case 'python':
        return '# Generated by Lowe CodeLab\npass\n';
      case 'c':
        return '/* Generated by Lowe CodeLab */\nint main(void) { return 0; }\n';
      case 'cpp':
        return '/* Generated by Lowe CodeLab */\nint main() { return 0; }\n';
    }
  }

  private baseScope(
    env: Map<string, ValueType>,
    arrayElem: Map<string, ValueType>,
    indent: string,
    inFunction: boolean,
    isMain: boolean,
    functionName: string | null,
    returnType: ValueType | null,
  ): BaseScope {
    return { env, arrayElem, indent, inFunction, isMain, functionName, returnType };
  }

  private typeCtx(scope: BaseScope): TypeContext {
    return {
      env: scope.env,
      arrayElem: scope.arrayElem,
      functions: this.info.functions,
      returns: this.info.returns,
      resolve: (name) => resolveFunction(name, this.info.functions),
    };
  }

  private typeOf(expr: Expr, scope: BaseScope): ValueType {
    return inferExprType(expr, this.typeCtx(scope));
  }

  /* ---------------------------------------------------------------- */
  /* Pseudocode                                                       */
  /* ---------------------------------------------------------------- */

  private generatePseudocode(): string {
    const lines: string[] = [];
    lines.push('// Generated by Lowe CodeLab - pseudocode target.');
    lines.push('START');
    lines.push('');

    for (const fn of this.program.functions) {
      lines.push(...this.renderPseudoFunction(fn));
      lines.push('');
    }

    const scope = this.baseScope(new Map(this.info.mainEnv), new Map(this.info.mainArrayElem), '', false, true, null, null);
    if (this.program.body.length > 0) {
      lines.push(...this.renderPseudoBlock(this.program.body, scope));
    }
    lines.push('');
    lines.push('STOP');
    return lines.join('\n') + '\n';
  }

  private pseudoDeclareType(type: ValueType): string {
    switch (type) {
      case 'string':
        return 'STRING';
      case 'bool':
        return 'BOOLEAN';
      case 'array':
        return 'ARRAY';
      default:
        return 'INTEGER';
    }
  }

  private renderPseudoFunction(fn: FunctionDef): string[] {
    const lines: string[] = [];
    const params = fn.params.map((param) => param.name).join(', ');
    lines.push(`FUNCTION ${fn.name}(${params})`);
    const env = new Map<string, ValueType>();
    for (const param of fn.params) env.set(param.name, param.type === 'any' ? 'number' : param.type);
    const info = this.info.functionEnv.get(fn.name);
    if (info) {
      for (const [key, value] of info.env) env.set(key, value);
    }
    const scope = this.baseScope(env, info?.arrayElem ?? new Map(), PSEUDO_INDENT, true, false, fn.name, this.info.returns.get(fn.name) ?? null);
    if (fn.body.length === 0) {
      lines.push(`${PSEUDO_INDENT}// empty function`);
    } else {
      lines.push(...this.renderPseudoBlock(fn.body, scope));
    }
    lines.push('ENDFUNCTION');
    return lines;
  }

  private renderPseudoBlock(statements: Statement[], scope: BaseScope): string[] {
    const lines: string[] = [];
    for (const statement of statements) {
      lines.push(...this.renderPseudoStatement(statement, scope));
    }
    return lines;
  }

  private pseudoChild(scope: BaseScope): BaseScope {
    return { ...scope, indent: scope.indent + PSEUDO_INDENT };
  }

  private renderPseudoStatement(statement: Statement, scope: BaseScope): string[] {
    const line = (text: string): string => scope.indent + text;
    switch (statement.kind) {
      case 'declare': {
        const type = statement.varType === 'any' ? this.typeOf(statement.init ?? { kind: 'number', value: 0, line: statement.line }, scope) : statement.varType;
        const init = statement.init ? ' = ' + this.renderPseudoExpr(statement.init, scope) : '';
        return [line(`DECLARE ${statement.name} AS ${this.pseudoDeclareType(type)}${init}`)];
      }
      case 'assign': {
        const target = this.renderPseudoTarget(statement.target, scope);
        const op = statement.op;
        return [line(`SET ${target} ${op} ${this.renderPseudoExpr(statement.value, scope)}`)];
      }
      case 'input': {
        const lines: string[] = [];
        if (statement.prompt) lines.push(line(`// prompt: ${JSON.stringify(statement.prompt)}`));
        // Pseudocode INPUT defaults to a number unless the variable is already
        // known to be text. Emit an explicit declaration so a Python string
        // input survives a round-trip.
        if (statement.inputType === 'string') {
          lines.push(line(`DECLARE ${statement.name} AS STRING`));
        } else if (statement.inputType === 'bool') {
          lines.push(line(`DECLARE ${statement.name} AS BOOLEAN`));
        }
        lines.push(line(`INPUT ${statement.name}`));
        return lines;
      }
      case 'output': {
        if (statement.values.length === 0) return [line('PRINT ""')];
        const values = statement.values.map((value) => this.renderPseudoExpr(value, scope));
        return [line('PRINT ' + values.join(', '))];
      }
      case 'if': {
        const lines: string[] = [];
        if (statement.branches.length === 0) {
          lines.push(line('IF FALSE THEN'));
        } else {
          statement.branches.forEach((branch, index) => {
            const prefix = index === 0 ? 'IF' : 'ELSE IF';
            lines.push(line(`${prefix} ${this.renderPseudoExpr(branch.condition, scope)} THEN`));
            lines.push(...this.renderPseudoBlock(branch.body, this.pseudoChild(scope)));
          });
        }
        if (statement.elseBody) {
          lines.push(line('ELSE'));
          lines.push(...this.renderPseudoBlock(statement.elseBody, this.pseudoChild(scope)));
        }
        lines.push(line('ENDIF'));
        return lines;
      }
      case 'while': {
        const lines: string[] = [];
        lines.push(line(`WHILE ${this.renderPseudoExpr(statement.condition, scope)} DO`));
        lines.push(...this.renderPseudoBlock(statement.body, this.pseudoChild(scope)));
        lines.push(line('ENDWHILE'));
        return lines;
      }
      case 'forRange': {
        const end = this.pseudoForEnd(statement, scope);
        const step = statement.step ? ` STEP ${this.renderPseudoExpr(statement.step, scope)}` : '';
        const lines: string[] = [];
        lines.push(line(`FOR ${statement.variable} = ${this.renderPseudoExpr(statement.start, scope)} TO ${end}${step}`));
        lines.push(...this.renderPseudoBlock(statement.body, this.pseudoChild(scope)));
        lines.push(line('ENDFOR'));
        return lines;
      }
      case 'forC': {
        const lines: string[] = [];
        if (statement.init) lines.push(...this.renderPseudoStatement(statement.init, scope));
        const condition = statement.condition ? this.renderPseudoExpr(statement.condition, scope) : 'TRUE';
        lines.push(line(`WHILE ${condition} DO`));
        const child = this.pseudoChild(scope);
        lines.push(...this.renderPseudoBlock(statement.body, child));
        if (statement.update) lines.push(...this.renderPseudoStatement(statement.update, child));
        lines.push(line('ENDWHILE'));
        if (containsContinue(statement.body) && (statement.update || statement.init)) {
          this.diagnostics.push({
            line: statement.line,
            message: 'Converting for(...) to a while loop can change the meaning of "continue".',
            severity: 'warning',
          });
        }
        return lines;
      }
      case 'return':
        return [line(statement.value ? `RETURN ${this.renderPseudoExpr(statement.value, scope)}` : 'RETURN')];
      case 'break':
        return [line('BREAK')];
      case 'continue':
        return [line('CONTINUE')];
      case 'expr':
        return [line(this.renderPseudoExpr(statement.expr, scope))];
    }
  }

  private pseudoForEnd(statement: Extract<Statement, { kind: 'forRange' }>, scope: BaseScope): string {
    if (statement.inclusive) return this.renderPseudoExpr(statement.end, scope);
    if (statement.step && !isNegativeStep(statement.step)) {
      // Sign is known only for literals.
      if (statement.step.kind !== 'number' && !(statement.step.kind === 'unary' && statement.step.operand.kind === 'number')) {
        this.diagnostics.push({
          line: statement.line,
          message: 'The for-loop step sign is unknown, so the exclusive range end is approximated with "- 1".',
          severity: 'warning',
        });
      }
    }
    const adjusted: Expr = {
      kind: 'binary',
      op: isNegativeStep(statement.step) ? '+' : '-',
      left: statement.end,
      right: { kind: 'number', value: 1, line: statement.line },
      line: statement.line,
    };
    return this.renderPseudoExpr(adjusted, scope);
  }

  private renderPseudoTarget(target: AssignTarget, scope: BaseScope): string {
    if (target.kind === 'variable') return target.name;
    return `${target.name}[${this.renderPseudoExpr(target.index, scope)}]`;
  }

  private renderPseudoExpr(expr: Expr, scope: BaseScope): string {
    switch (expr.kind) {
      case 'number':
        return formatNumber(expr.value);
      case 'string':
        return JSON.stringify(expr.value);
      case 'bool':
        return expr.value ? 'TRUE' : 'FALSE';
      case 'var':
        return expr.name;
      case 'unary':
        return expr.op === '!' ? `NOT (${this.renderPseudoExpr(expr.operand, scope)})` : `-(${this.renderPseudoExpr(expr.operand, scope)})`;
      case 'binary': {
        const op = expr.op === '&&' ? 'AND' : expr.op === '||' ? 'OR' : expr.op;
        if (op === '+' && this.typeOf(expr, scope) === 'string') {
          const left = this.coercePseudoString(expr.left, scope);
          const right = this.coercePseudoString(expr.right, scope);
          return `(${left} + ${right})`;
        }
        return `(${this.renderPseudoExpr(expr.left, scope)} ${op} ${this.renderPseudoExpr(expr.right, scope)})`;
      }
      case 'call':
        return this.renderPseudoCall(expr, scope);
      case 'index':
        return `${expr.name}[${this.renderPseudoExpr(expr.index, scope)}]`;
      case 'array':
        return `[${expr.elements.map((element) => this.renderPseudoExpr(element, scope)).join(', ')}]`;
    }
  }

  private coercePseudoString(expr: Expr, scope: BaseScope): string {
    if (this.typeOf(expr, scope) === 'string') return this.renderPseudoExpr(expr, scope);
    return `str(${this.renderPseudoExpr(expr, scope)})`;
  }

  private renderPseudoCall(call: Extract<Expr, { kind: 'call' }>, scope: BaseScope): string {
    const lower = call.name.toLowerCase();
    if (BUILTIN_NAMES.has(lower) && !resolveFunction(call.name, this.info.functions)) {
      const args = call.args.map((arg) => this.renderPseudoExpr(arg, scope));
      if (lower === 'str' || lower === 'chr' || lower === 'int' || lower === 'float' || lower === 'bool') {
        return `${lower}(${args.join(', ')})`;
      }
      if (lower === 'len') return `len(${args.join(', ')})`;
      if (lower === 'min' || lower === 'max') return `${lower}(${args.join(', ')})`;
      return `${lower}(${args.join(', ')})`;
    }
    const fn = resolveFunction(call.name, this.info.functions);
    if (!fn && !MATH_FUNCTIONS.has(lower)) {
      this.diagnostics.push({
        line: call.line,
        message: `Unknown function "${call.name}"; generated pseudocode keeps the call as-is.`,
        severity: 'warning',
      });
    }
    return `${call.name}(${call.args.map((arg) => this.renderPseudoExpr(arg, scope)).join(', ')})`;
  }

  /* ---------------------------------------------------------------- */
  /* Python                                                           */
  /* ---------------------------------------------------------------- */

  private generatePython(): string {
    const bodyChunks: string[] = [];
    for (const fn of this.program.functions) {
      bodyChunks.push(this.renderPythonFunction(fn));
    }
    const mainScope = this.baseScope(new Map(this.info.mainEnv), new Map(this.info.mainArrayElem), '', false, true, null, null);
    const mainLines = this.renderPythonBlock(this.program.body, mainScope);
    if (mainLines.length > 0) bodyChunks.push(mainLines.join('\n'));

    const header: string[] = ['# Generated by Lowe CodeLab - Python target.'];
    if (this.needsPythonMath) header.push('import math');
    const chunks: string[] = [header.join('\n')];
    chunks.push(...bodyChunks);
    if (bodyChunks.length === 0) chunks.push('pass');
    return chunks.join('\n\n') + '\n';
  }

  private pythonDeclareDefault(type: ValueType): string {
    switch (type) {
      case 'string':
        return '""';
      case 'bool':
        return 'False';
      case 'array':
        return '[]';
      default:
        return '0';
    }
  }

  private renderPythonFunction(fn: FunctionDef): string {
    const lines: string[] = [];
    const params = fn.params.map((param) => param.name).join(', ');
    lines.push(`def ${fn.name}(${params}):`);
    const env = new Map<string, ValueType>();
    for (const param of fn.params) env.set(param.name, param.type === 'any' ? 'number' : param.type);
    const info = this.info.functionEnv.get(fn.name);
    if (info) for (const [key, value] of info.env) env.set(key, value);
    const scope = this.baseScope(env, info?.arrayElem ?? new Map(), PY_INDENT, true, false, fn.name, this.info.returns.get(fn.name) ?? null);
    const body = this.renderPythonBlock(fn.body, scope);
    if (body.length === 0) lines.push(`${PY_INDENT}pass`);
    else lines.push(...body);
    return lines.join('\n');
  }

  private renderPythonBlock(statements: Statement[], scope: BaseScope): string[] {
    const lines: string[] = [];
    for (const statement of statements) lines.push(...this.renderPythonStatement(statement, scope));
    return lines;
  }

  private pythonChild(scope: BaseScope): BaseScope {
    return { ...scope, indent: scope.indent + PY_INDENT };
  }

  private renderPythonStatement(statement: Statement, scope: BaseScope): string[] {
    const line = (text: string): string => scope.indent + text;
    switch (statement.kind) {
      case 'declare': {
        const type = statement.varType;
        const value = statement.init ? this.renderPythonExpr(statement.init, scope) : this.pythonDeclareDefault(type);
        return [line(`${statement.name} = ${value}`)];
      }
      case 'assign':
        return [line(`${this.renderPythonTarget(statement.target, scope)} ${statement.op} ${this.renderPythonExpr(statement.value, scope)}`)];
      case 'input': {
        const prompt = statement.prompt ? `(${JSON.stringify(statement.prompt)})` : '()';
        if (statement.inputType === 'string') return [line(`${statement.name} = input${prompt}`)];
        if (statement.inputType === 'bool') return [line(`${statement.name} = bool(int(input${prompt}))`)];
        return [line(`${statement.name} = int(input${prompt})`)];
      }
      case 'output': {
        const values = statement.values.map((value) => this.renderPythonExpr(value, scope));
        return [line(`print(${values.join(', ')})`)];
      }
      case 'if': {
        const lines: string[] = [];
        if (statement.branches.length === 0) {
          lines.push(line('if False:'));
          lines.push(`${scope.indent}${PY_INDENT}pass`);
        } else {
          statement.branches.forEach((branch, index) => {
            const keyword = index === 0 ? 'if' : 'elif';
            lines.push(line(`${keyword} ${this.renderPythonExpr(branch.condition, scope)}:`));
            const body = this.renderPythonBlock(branch.body, this.pythonChild(scope));
            if (body.length === 0) lines.push(`${scope.indent}${PY_INDENT}pass`);
            else lines.push(...body);
          });
        }
        if (statement.elseBody) {
          lines.push(line('else:'));
          const body = this.renderPythonBlock(statement.elseBody, this.pythonChild(scope));
          if (body.length === 0) lines.push(`${scope.indent}${PY_INDENT}pass`);
          else lines.push(...body);
        }
        return lines;
      }
      case 'while': {
        const lines: string[] = [];
        lines.push(line(`while ${this.renderPythonExpr(statement.condition, scope)}:`));
        const body = this.renderPythonBlock(statement.body, this.pythonChild(scope));
        if (body.length === 0) lines.push(`${scope.indent}${PY_INDENT}pass`);
        else lines.push(...body);
        return lines;
      }
      case 'forRange': {
        const range = this.pythonRange(statement, scope);
        const lines: string[] = [];
        lines.push(line(`for ${statement.variable} in ${range}:`));
        const body = this.renderPythonBlock(statement.body, this.pythonChild(scope));
        if (body.length === 0) lines.push(`${scope.indent}${PY_INDENT}pass`);
        else lines.push(...body);
        return lines;
      }
      case 'forC': {
        const lines: string[] = [];
        if (statement.init) lines.push(...this.renderPythonStatement(statement.init, scope));
        const condition = statement.condition ? this.renderPythonExpr(statement.condition, scope) : 'True';
        lines.push(line(`while ${condition}:`));
        const child = this.pythonChild(scope);
        const body = this.renderPythonBlock(statement.body, child);
        if (statement.update) body.push(...this.renderPythonStatement(statement.update, child));
        if (body.length === 0) lines.push(`${scope.indent}${PY_INDENT}pass`);
        else lines.push(...body);
        if (containsContinue(statement.body) && (statement.update || statement.init)) {
          this.diagnostics.push({
            line: statement.line,
            message: 'Converting for(...) to a while loop can change the meaning of "continue".',
            severity: 'warning',
          });
        }
        return lines;
      }
      case 'return': {
        if (!scope.inFunction) {
          this.diagnostics.push({
            line: statement.line,
            message: 'A top-level return/STOP has no equivalent in Python and was omitted.',
            severity: 'warning',
          });
          return [];
        }
        return [line(statement.value ? `return ${this.renderPythonExpr(statement.value, scope)}` : 'return')];
      }
      case 'break':
        return [line('break')];
      case 'continue':
        return [line('continue')];
      case 'expr':
        return [line(this.renderPythonExpr(statement.expr, scope))];
    }
  }

  private pythonRange(statement: Extract<Statement, { kind: 'forRange' }>, scope: BaseScope): string {
    let endExpr = statement.end;
    if (statement.inclusive) {
      const step: Expr | null = statement.step;
      if (step && step.kind !== 'number' && !(step.kind === 'unary' && step.operand.kind === 'number')) {
        this.diagnostics.push({
          line: statement.line,
          message: 'The inclusive FOR step sign is unknown, so the Python range end assumes a positive step.',
          severity: 'warning',
        });
      }
      endExpr = {
        kind: 'binary',
        op: isNegativeStep(step) ? '-' : '+',
        left: endExpr,
        right: { kind: 'number', value: 1, line: statement.line },
        line: statement.line,
      };
    }
    const startIsZero = statement.start.kind === 'number' && statement.start.value === 0;
    if (!statement.step && startIsZero) {
      return `range(${this.renderPythonExpr(endExpr, scope)})`;
    }
    if (!statement.step) {
      return `range(${this.renderPythonExpr(statement.start, scope)}, ${this.renderPythonExpr(endExpr, scope)})`;
    }
    return `range(${this.renderPythonExpr(statement.start, scope)}, ${this.renderPythonExpr(endExpr, scope)}, ${this.renderPythonExpr(statement.step, scope)})`;
  }

  private renderPythonTarget(target: AssignTarget, scope: BaseScope): string {
    if (target.kind === 'variable') return target.name;
    return `${target.name}[${this.renderPythonExpr(target.index, scope)}]`;
  }

  private renderPythonExpr(expr: Expr, scope: BaseScope): string {
    switch (expr.kind) {
      case 'number':
        return formatNumber(expr.value);
      case 'string':
        return escapePyString(expr.value);
      case 'bool':
        return expr.value ? 'True' : 'False';
      case 'var':
        return expr.name;
      case 'unary':
        return expr.op === '!' ? `not (${this.renderPythonExpr(expr.operand, scope)})` : `-(${this.renderPythonExpr(expr.operand, scope)})`;
      case 'binary': {
        if (expr.op === '+' && this.typeOf(expr, scope) === 'string') {
          return `(${this.coercePythonString(expr.left, scope)} + ${this.coercePythonString(expr.right, scope)})`;
        }
        const op = expr.op === '&&' ? 'and' : expr.op === '||' ? 'or' : expr.op;
        return `(${this.renderPythonExpr(expr.left, scope)} ${op} ${this.renderPythonExpr(expr.right, scope)})`;
      }
      case 'call':
        return this.renderPythonCall(expr, scope);
      case 'index':
        return `${expr.name}[${this.renderPythonExpr(expr.index, scope)}]`;
      case 'array':
        return `[${expr.elements.map((element) => this.renderPythonExpr(element, scope)).join(', ')}]`;
    }
  }

  private coercePythonString(expr: Expr, scope: BaseScope): string {
    if (this.typeOf(expr, scope) === 'string') return this.renderPythonExpr(expr, scope);
    return `str(${this.renderPythonExpr(expr, scope)})`;
  }

  private renderPythonCall(call: Extract<Expr, { kind: 'call' }>, scope: BaseScope): string {
    const lower = call.name.toLowerCase();
    const userFn = resolveFunction(call.name, this.info.functions);
    if (userFn) {
      return `${userFn.name}(${call.args.map((arg) => this.renderPythonExpr(arg, scope)).join(', ')})`;
    }
    const args = call.args.map((arg) => this.renderPythonExpr(arg, scope));

    if (lower === 'input') {
      this.diagnostics.push({ line: call.line, message: 'input() used inside an expression is not represented in the IR.', severity: 'warning' });
      return `input(${args.join(', ')})`;
    }
    if (lower === 'len') return `len(${args[0] ?? '[]'})`;
    if (lower === 'min' || lower === 'max') return `${lower}(${args.join(', ')})`;
    if (lower === 'abs') return `abs(${args[0] ?? '0'})`;
    if (lower === 'int' || lower === 'float' || lower === 'bool' || lower === 'str' || lower === 'chr' || lower === 'round' || lower === 'pow') {
      return `${lower}(${args.join(', ')})`;
    }
    if (lower === 'fabs' || lower === 'sqrt' || lower === 'floor' || lower === 'ceil' || lower === 'sin' || lower === 'cos' || lower === 'tan' || lower === 'log' || lower === 'log10' || lower === 'exp' || lower === 'fmin' || lower === 'fmax') {
      this.needsPythonMath = true;
      const mapped = lower === 'fabs' ? 'fabs' : lower === 'fmin' ? 'min' : lower === 'fmax' ? 'max' : lower;
      return `math.${mapped}(${args.join(', ')})`;
    }
    this.diagnostics.push({
      line: call.line,
      message: `Unsupported function "${call.name}" for Python generation.`,
      severity: 'error',
    });
    return '0';
  }

  /* ---------------------------------------------------------------- */
  /* C / C++                                                          */
  /* ---------------------------------------------------------------- */

  private isCpp(): boolean {
    return this.target === 'cpp';
  }

  private cTypeForVariable(type: ValueType): string {
    if (this.isCpp()) {
      switch (type) {
        case 'string':
          return 'std::string';
        case 'bool':
          return 'bool';
        case 'array':
          return 'double';
        default:
          return 'double';
      }
    }
    switch (type) {
      case 'string':
        return 'char';
      case 'bool':
        return 'bool';
      case 'array':
        return 'double';
      default:
        return 'double';
    }
  }

  private cTypeForParam(type: ValueType): string {
    if (this.isCpp()) {
      switch (type) {
        case 'string':
          return 'std::string';
        case 'bool':
          return 'bool';
        case 'array':
          return 'double *';
        default:
          return 'double';
      }
    }
    switch (type) {
      case 'string':
        return 'const char *';
      case 'bool':
        return 'bool';
      case 'array':
        return 'double *';
      default:
        return 'double';
    }
  }

  private cTypeForReturn(type: ValueType): string {
    if (this.isCpp()) {
      switch (type) {
        case 'string':
          return 'std::string';
        case 'bool':
          return 'bool';
        case 'array':
          return 'double *';
        default:
          return 'double';
      }
    }
    switch (type) {
      case 'string':
        return 'const char *';
      case 'bool':
        return 'bool';
      case 'array':
        return 'double *';
      default:
        return 'double';
    }
  }

  private generateC(dialect: 'c' | 'cpp'): string {
    const prototypes: string[] = [];
    const functionChunks: string[] = [];
    const mainChunk = this.renderCMain();

    for (const fn of this.program.functions) {
      prototypes.push(this.renderCPrototype(fn));
      functionChunks.push(this.renderCFunction(fn));
    }
    // Generate main after functions so warnings/helpers are collected before
    // they are emitted, but keep main last in the file.
    const chunks: string[] = [];
    const header: string[] = [];
    header.push(`/* Generated by Lowe CodeLab - ${dialect === 'cpp' ? 'C++' : 'C'} target. */`);
    if (dialect === 'cpp') {
      header.push('#include <iostream>');
      header.push('#include <string>');
      header.push('#include <sstream>');
      header.push('#include <cmath>');
      header.push('#include <algorithm>');
      header.push('#include <vector>');
    } else {
      header.push('#include <stdio.h>');
      header.push('#include <stdlib.h>');
      header.push('#include <string.h>');
      header.push('#include <math.h>');
      header.push('#include <stdbool.h>');
    }

    if (dialect === 'cpp' && this.needsCppStringHelper) {
      header.push('');
      header.push('static std::string lc_str(double value) {');
      header.push('    std::ostringstream out;');
      header.push('    out << value;');
      header.push('    return out.str();');
      header.push('}');
      header.push('static std::string lc_str(bool value) { return value ? "true" : "false"; }');
      header.push('static std::string lc_str(const std::string &value) { return value; }');
      header.push('static std::string lc_str(const char *value) { return std::string(value); }');
    }

    chunks.push(header.join('\n'));
    if (prototypes.length > 0) chunks.push(prototypes.join('\n'));
    if (functionChunks.length > 0) chunks.push(functionChunks.join('\n\n'));
    chunks.push(mainChunk);
    return chunks.join('\n\n') + '\n';
  }

  private renderCPrototype(fn: FunctionDef): string {
    const returnType = this.cFunctionReturnType(fn);
    const params = fn.params.map((param) => {
      if (param.type === 'array') {
        this.diagnostics.push({
          line: fn.line,
          message: `Array parameter "${param.name}" in "${fn.name}" is not fully supported; a pointer is generated.`,
          severity: 'warning',
        });
      }
      return `${this.cTypeForParam(param.type)} ${param.name}`;
    });
    return `static ${returnType} ${fn.name}(${params.join(', ')});`;
  }

  private cFunctionReturnType(fn: FunctionDef): string {
    const returns = this.info.returns.get(fn.name) ?? null;
    if (returns === null) return 'void';
    if (returns === 'array') {
      this.diagnostics.push({
        line: fn.line,
        message: `Function "${fn.name}" returns an array, which is not supported in C/C++; a pointer is generated.`,
        severity: 'warning',
      });
      return 'double *';
    }
    return this.cTypeForReturn(returns);
  }

  private renderCFunction(fn: FunctionDef): string {
    const lines: string[] = [];
    const returnType = this.cFunctionReturnType(fn);
    const params = fn.params.map((param) => `${this.cTypeForParam(param.type)} ${param.name}`);
    lines.push(`static ${returnType} ${fn.name}(${params.join(', ')}) {`);

    const info = this.info.functionEnv.get(fn.name);
    const scope = this.createCScope(
      fn.body,
      info?.env ?? new Map(),
      info?.arrayElem ?? new Map(),
      new Set(fn.params.map((param) => param.name)),
      C_INDENT,
      true,
      false,
      fn.name,
      this.info.returns.get(fn.name) ?? null,
    );
    lines.push(...this.renderCDeclarations(scope));
    lines.push(...this.renderCBlock(fn.body, scope));
    lines.push('}');
    return lines.join('\n');
  }

  private renderCMain(): string {
    const lines: string[] = [];
    lines.push(this.isCpp() ? 'int main() {' : 'int main(void) {');
    const scope = this.createCScope(this.program.body, new Map(this.info.mainEnv), new Map(this.info.mainArrayElem), new Set(), C_INDENT, false, true, null, null);
    lines.push(...this.renderCDeclarations(scope));
    lines.push(...this.renderCBlock(this.program.body, scope));
    lines.push(`${C_INDENT}return 0;`);
    lines.push('}');
    return lines.join('\n');
  }

  private createCScope(
    body: Statement[],
    env: Map<string, ValueType>,
    arrayElem: Map<string, ValueType>,
    params: Set<string>,
    indent: string,
    inFunction: boolean,
    isMain: boolean,
    functionName: string | null,
    returnType: ValueType | null,
  ): CScope {
    const explicit = collectExplicit(body);
    const firstArray = collectFirstArrayAssignments(body, explicit, env);
    const hoist: string[] = [];
    for (const name of env.keys()) {
      if (params.has(name) || explicit.has(name) || firstArray.has(name)) continue;
      hoist.push(name);
    }
    return {
      env,
      arrayElem,
      explicit,
      params,
      declared: new Set(hoist),
      hoist,
      indent,
      inFunction,
      isMain,
      returnType,
      functionName,
    };
  }

  private renderCDeclarations(scope: CScope): string[] {
    const lines: string[] = [];
    for (const name of scope.hoist) {
      const type = scope.env.get(name) ?? 'number';
      lines.push(...this.renderCHoistedDeclaration(name, type, scope));
    }
    return lines;
  }

  private renderCHoistedDeclaration(name: string, type: ValueType, scope: CScope): string[] {
    const line = (text: string): string => scope.indent + text;
    if (type === 'string') {
      if (this.isCpp()) return [line(`std::string ${name} = "";`)];
      return [line(`char ${name}[256] = "";`)];
    }
    if (type === 'bool') return [line(`bool ${name} = false;`)];
    if (type === 'array') {
      this.diagnostics.push({
        line: 1,
        message: `Array "${name}" has no known size; 100 elements were assumed.`,
        severity: 'warning',
      });
      return [line(`double ${name}[100];`)];
    }
    return [line(`double ${name} = 0;`)];
  }

  private cChild(scope: CScope): CScope {
    return { ...scope, indent: scope.indent + C_INDENT };
  }

  private renderCBlock(statements: Statement[], scope: CScope): string[] {
    const lines: string[] = [];
    for (const statement of statements) lines.push(...this.renderCStatement(statement, scope));
    return lines;
  }

  private renderCStatement(statement: Statement, scope: CScope): string[] {
    const line = (text: string): string => scope.indent + text;
    switch (statement.kind) {
      case 'declare': {
        const lines = this.renderCDeclare(statement, scope);
        scope.declared.add(statement.name);
        return lines;
      }
      case 'assign':
        return this.renderCAssign(statement.target, statement.op, statement.value, statement.line, scope);
      case 'input':
        return this.renderCInput(statement, scope);
      case 'output':
        return this.renderCOutput(statement.values, statement.line, scope);
      case 'if': {
        const lines: string[] = [];
        if (statement.branches.length === 0) {
          lines.push(line('if (false) {'));
          lines.push(line('}'));
        } else {
          statement.branches.forEach((branch, index) => {
            const prefix = index === 0 ? 'if' : '} else if';
            lines.push(line(`${prefix} (${this.renderCExpr(branch.condition, scope)}) {`));
            lines.push(...this.renderCBlock(branch.body, this.cChild(scope)));
          });
          lines.push(line('}'));
        }
        if (statement.elseBody) {
          lines.push(line('else {'));
          lines.push(...this.renderCBlock(statement.elseBody, this.cChild(scope)));
          lines.push(line('}'));
        }
        return lines;
      }
      case 'while': {
        const lines: string[] = [];
        lines.push(line(`while (${this.renderCExpr(statement.condition, scope)}) {`));
        lines.push(...this.renderCBlock(statement.body, this.cChild(scope)));
        lines.push(line('}'));
        return lines;
      }
      case 'forRange': {
        const end = this.renderCExpr(statement.end, scope);
        const negative = isNegativeStep(statement.step);
        const comparator = statement.inclusive ? (negative ? '>=' : '<=') : negative ? '>' : '<';
        const step = statement.step ? this.renderCExpr(statement.step, scope) : '1';
        if (statement.step && statement.step.kind !== 'number' && !(statement.step.kind === 'unary' && statement.step.operand.kind === 'number')) {
          this.diagnostics.push({
            line: statement.line,
            message: 'The for-loop step sign is unknown; the C loop condition assumes a positive step.',
            severity: 'warning',
          });
        }
        const lines: string[] = [];
        if (!scope.declared.has(statement.variable) && !scope.explicit.has(statement.variable) && !scope.params.has(statement.variable)) {
          lines.push(line(`double ${statement.variable} = 0;`));
          scope.declared.add(statement.variable);
        }
        lines.push(
          line(
            `for (${statement.variable} = ${this.renderCExpr(statement.start, scope)}; ${statement.variable} ${comparator} ${end}; ${statement.variable} += ${step}) {`,
          ),
        );
        lines.push(...this.renderCBlock(statement.body, this.cChild(scope)));
        lines.push(line('}'));
        return lines;
      }
      case 'forC': {
        let initText = '';
        if (statement.init) {
          if (statement.init.kind === 'declare') {
            const decl = this.renderCDeclare(statement.init, scope);
            scope.declared.add(statement.init.name);
            initText = (decl[0] ?? '').trim().replace(/;$/, '');
          } else {
            initText = this.renderCInlineStatement(statement.init, scope);
          }
        }
        const condition = statement.condition ? this.renderCExpr(statement.condition, scope) : '';
        const update = statement.update ? this.renderCInlineStatement(statement.update, scope) : '';
        const lines: string[] = [];
        lines.push(line(`for (${initText}; ${condition}; ${update}) {`));
        lines.push(...this.renderCBlock(statement.body, this.cChild(scope)));
        lines.push(line('}'));
        if (containsContinue(statement.body)) {
          this.diagnostics.push({
            line: statement.line,
            message: 'A "continue" inside for(...) is preserved by C/C++ and keeps the update expression.',
            severity: 'info',
          });
        }
        return lines;
      }
      case 'return':
        return this.renderCReturn(statement, scope);
      case 'break':
        return [line('break;')];
      case 'continue':
        return [line('continue;')];
      case 'expr':
        return [line(`${this.renderCExpr(statement.expr, scope)};`)];
    }
  }

  private renderCDeclare(statement: Extract<Statement, { kind: 'declare' }>, scope: CScope): string[] {
    const line = (text: string): string => scope.indent + text;
    let type = statement.varType;
    if (type === 'any') {
      type = statement.init ? this.typeOf(statement.init, scope) : 'number';
      if (type === 'any') type = 'number';
    }
    scope.env.set(statement.name, type);

    if (type === 'array') {
      const init = statement.init?.kind === 'array' ? statement.init : null;
      if (!init) {
        this.diagnostics.push({
          line: statement.line,
          message: `Array "${statement.name}" has no known size; 100 elements were assumed.`,
          severity: 'warning',
        });
        return [line(`double ${statement.name}[100];`)];
      }
      const elementType = this.typeOf(init.elements[0] ?? { kind: 'number', value: 0, line: statement.line }, scope);
      scope.arrayElem.set(statement.name, elementType === 'any' ? 'number' : elementType);
      const size = init.elements.length;
      if (size === 0) return [line(`double ${statement.name}[1] = {0};`)];
      if (elementType === 'string') {
        const values = init.elements.map((element) => this.renderCExpr(element, scope)).join(', ');
        return [line(`${this.isCpp() ? 'std::string' : 'const char *'} ${statement.name}[${size}] = {${values}};`)];
      }
      if (elementType === 'bool') {
        return [line(`bool ${statement.name}[${size}] = {${init.elements.map((element) => this.renderCExpr(element, scope)).join(', ')}};`)];
      }
      if (elementType === 'array') {
        this.diagnostics.push({ line: statement.line, message: 'Nested arrays are not supported.', severity: 'warning' });
      }
      return [line(`double ${statement.name}[${size}] = {${init.elements.map((element) => this.renderCExpr(element, scope)).join(', ')}};`)];
    }

    if (type === 'string') {
      if (this.isCpp()) {
        const value = statement.init ? this.renderCExpr(statement.init, scope) : '""';
        return [line(`std::string ${statement.name} = ${value};`)];
      }
      if (statement.init && statement.init.kind === 'string') {
        return [line(`char ${statement.name}[256] = ${escapeCString(statement.init.value)};`)];
      }
      const lines: string[] = [line(`char ${statement.name}[256] = "";`)];
      if (statement.init) {
        lines.push(...this.renderCStringAssign(statement.name, '=', statement.init, statement.line, scope));
      }
      return lines;
    }

    if (type === 'bool') {
      const value = statement.init ? this.renderCExpr(statement.init, scope) : 'false';
      return [line(`bool ${statement.name} = ${value};`)];
    }

    const value = statement.init ? this.renderCExpr(statement.init, scope) : '0';
    return [line(`double ${statement.name} = ${value};`)];
  }

  private renderCInlineStatement(statement: Statement, scope: CScope): string {
    switch (statement.kind) {
      case 'declare':
        scope.declared.add(statement.name);
        return (this.renderCDeclare(statement, scope)[0] ?? '').replace(/;$/, '').trim();
      case 'assign':
        return this.renderCAssign(statement.target, statement.op, statement.value, statement.line, scope)[0]?.replace(/;$/, '').trim() ?? '';
      case 'expr':
        return this.renderCExpr(statement.expr, scope);
      default:
        return '';
    }
  }

  private renderCAssign(target: AssignTarget, op: AssignOp, value: Expr, lineNumber: number, scope: CScope): string[] {
    const line = (text: string): string => scope.indent + text;
    if (target.kind === 'index') {
      const baseType = scope.env.get(target.name);
      if (!scope.declared.has(target.name) && !scope.explicit.has(target.name) && !scope.params.has(target.name)) {
        scope.declared.add(target.name);
        scope.env.set(target.name, 'array');
        if (!scope.arrayElem.has(target.name)) scope.arrayElem.set(target.name, this.typeOf(value, scope));
        return [line(`double ${target.name}[100];`), line(`${target.name}[${this.renderCIndex(target.index, scope)}] ${op} ${this.renderCExpr(value, scope)};`)];
      }
      if (baseType === 'string') {
        this.diagnostics.push({ line: lineNumber, message: 'Indexed assignment into strings is not supported.', severity: 'warning' });
        return [line(`/* unsupported string index assignment */`)];
      }
      return [line(`${target.name}[${this.renderCIndex(target.index, scope)}] ${op} ${this.renderCExpr(value, scope)};`)];
    }

    const name = target.name;
    let type = scope.env.get(name);
    if (!type || type === 'any') {
      type = this.typeOf(value, scope);
      if (type === 'any') type = 'number';
      scope.env.set(name, type);
    }

    if (!scope.declared.has(name) && !scope.explicit.has(name) && !scope.params.has(name)) {
      if (op === '=' && value.kind === 'array' && type === 'array') {
        scope.declared.add(name);
        const declaration: Extract<Statement, { kind: 'declare' }> = { kind: 'declare', name, varType: 'array', init: value, line: lineNumber };
        return this.renderCDeclare(declaration, scope);
      }
      scope.declared.add(name);
      if (type === 'string') {
        const lines: string[] = this.isCpp() ? [line(`std::string ${name} = "";`)] : [line(`char ${name}[256] = "";`)];
        if (op === '=') lines.push(...this.renderCStringAssign(name, '=', value, lineNumber, scope));
        return lines;
      }
      if (type === 'array') {
        return [line(`double ${name}[100];`), line(`${name} = ${this.renderCExpr(value, scope)};`)];
      }
      const defaultValue = type === 'bool' ? 'false' : '0';
      return [line(`${this.cTypeForVariable(type)} ${name} = ${defaultValue};`), line(`${name} ${op} ${this.renderCExpr(value, scope)};`)];
    }

    if (type === 'string') {
      if (this.isCpp()) {
        return [line(`${name} ${op} ${this.renderCExpr(value, scope)};`)];
      }
      if (op === '=' || op === '+=') return this.renderCStringAssign(name, op, value, lineNumber, scope);
      this.diagnostics.push({ line: lineNumber, message: `String operator "${op}" is not supported.`, severity: 'warning' });
      return [line(`/* unsupported string operator ${op} */`)];
    }

    if (type === 'array') {
      this.diagnostics.push({ line: lineNumber, message: 'Whole-array assignment is not supported in C/C++.', severity: 'warning' });
      return [line(`/* unsupported array assignment */`)];
    }

    return [line(`${name} ${op} ${this.renderCExpr(value, scope)};`)];
  }

  private renderCStringAssign(name: string, op: '=' | '+=', value: Expr, lineNumber: number, scope: CScope): string[] {
    const line = (text: string): string => scope.indent + text;
    const format = this.cStringFormat(value, scope);
    if (op === '=') {
      return [line(`snprintf(${name}, sizeof ${name}, "${format.format}", ${format.args.join(', ') || ''});`.replace(', );', ');'))];
    }
    return [
      line(
        `snprintf(${name} + strlen(${name}), sizeof ${name} - strlen(${name}), "${format.format}", ${format.args.join(', ') || ''});`.replace(
          ', );',
          ');',
        ),
      ),
    ];
  }

  private cStringFormat(expr: Expr, scope: CScope): { format: string; args: string[] } {
    let format = '';
    const args: string[] = [];
    const visit = (node: Expr): void => {
      if (node.kind === 'binary' && node.op === '+' && this.typeOf(node, scope) === 'string') {
        visit(node.left);
        visit(node.right);
        return;
      }
      if (node.kind === 'string') {
        format += escapeFormatText(node.value);
        return;
      }
      if (node.kind === 'call' && node.name.toLowerCase() === 'str' && node.args[0]) {
        const arg = node.args[0];
        const type = this.typeOf(arg, scope);
        if (type === 'string') {
          format += '%s';
        } else if (type === 'bool') {
          format += '%d';
        } else {
          format += '%g';
        }
        args.push(this.renderCExpr(arg, scope));
        return;
      }
      if (node.kind === 'call' && node.name.toLowerCase() === 'chr' && node.args[0]) {
        format += '%c';
        args.push(`(int)(${this.renderCExpr(node.args[0], scope)})`);
        return;
      }
      const type = this.typeOf(node, scope);
      if (type === 'string') {
        format += '%s';
      } else if (type === 'bool') {
        format += '%d';
      } else if (type === 'array') {
        this.diagnostics.push({ line: node.line, message: 'Arrays cannot be converted to strings.', severity: 'warning' });
        format += '%s';
        args.push('""');
        return;
      } else {
        format += '%g';
      }
      args.push(this.renderCExpr(node, scope));
    };
    visit(expr);
    return { format, args };
  }

  private renderCInput(statement: Extract<Statement, { kind: 'input' }>, scope: CScope): string[] {
    const line = (text: string): string => scope.indent + text;
    const lines: string[] = [];
    if (!scope.declared.has(statement.name) && !scope.explicit.has(statement.name)) {
      if (statement.inputType === 'string') {
        lines.push(this.isCpp() ? line(`std::string ${statement.name} = "";`) : line(`char ${statement.name}[256] = "";`));
      } else if (statement.inputType === 'bool') {
        lines.push(line(`bool ${statement.name} = false;`));
      } else {
        lines.push(line(`double ${statement.name} = 0;`));
      }
      scope.declared.add(statement.name);
    }

    if (statement.prompt) {
      if (this.isCpp()) lines.push(line(`std::cout << ${escapeCString(statement.prompt)};`));
      else lines.push(line(`printf("%s", ${escapeCString(statement.prompt)});`));
    }

    if (this.isCpp()) {
      lines.push(line(`std::cin >> ${statement.name};`));
      return lines;
    }

    if (statement.inputType === 'string') {
      lines.push(line(`scanf("%255s", ${statement.name});`));
      return lines;
    }
    if (statement.inputType === 'bool') {
      lines.push(line('{'));
      lines.push(line(`    int lc_bool_temp = 0;`));
      lines.push(line(`    scanf("%d", &lc_bool_temp);`));
      lines.push(line(`    ${statement.name} = lc_bool_temp != 0;`));
      lines.push(line('}'));
      return lines;
    }
    lines.push(line(`scanf("%lf", &${statement.name});`));
    return lines;
  }

  private renderCOutput(values: Expr[], lineNumber: number, scope: CScope): string[] {
    const line = (text: string): string => scope.indent + text;
    if (this.isCpp()) {
      const pieces: string[] = [];
      values.forEach((value, index) => {
        const parts = this.coutParts(value, scope);
        if (parts.length === 0) return;
        if (index > 0 && pieces.length > 0) pieces.push('" "');
        pieces.push(...parts);
      });
      if (pieces.length === 0) return [line('std::cout << std::endl;')];
      return [line(`std::cout << ${pieces.join(' << ')} << std::endl;`)];
    }

    let format = '';
    const args: string[] = [];
    values.forEach((value, index) => {
      if (index > 0 && format.length > 0) format += ' ';
      for (const part of this.cFormatParts(value, scope)) {
        format += part.format;
        if (part.arg !== undefined) args.push(part.arg);
      }
    });

    const argumentText = args.length > 0 ? `, ${args.join(', ')}` : '';
    if (format.length === 0) return [line(`printf("\\n");`)];
    return [line(`printf("${format}\\n"${argumentText});`)];
  }

  private cFormatParts(expr: Expr, scope: CScope): Array<{ format: string; arg?: string }> {
    if (expr.kind === 'binary' && expr.op === '+' && this.typeOf(expr, scope) === 'string') {
      return [...this.cFormatParts(expr.left, scope), ...this.cFormatParts(expr.right, scope)];
    }
    if (expr.kind === 'string') {
      return expr.value.length > 0 ? [{ format: escapeFormatText(expr.value) }] : [];
    }
    if (expr.kind === 'call' && expr.name.toLowerCase() === 'str' && expr.args[0]) {
      const arg = expr.args[0];
      const type = this.typeOf(arg, scope);
      if (type === 'string') return [{ format: '%s', arg: this.renderCExpr(arg, scope) }];
      if (type === 'bool') return [{ format: '%d', arg: this.renderCExpr(arg, scope) }];
      return [{ format: '%g', arg: this.renderCExpr(arg, scope) }];
    }
    if (expr.kind === 'call' && expr.name.toLowerCase() === 'chr' && expr.args[0]) {
      return [{ format: '%c', arg: `(int)(${this.renderCExpr(expr.args[0], scope)})` }];
    }
    const type = this.typeOf(expr, scope);
    if (type === 'string') return [{ format: '%s', arg: this.renderCExpr(expr, scope) }];
    if (type === 'bool') return [{ format: '%d', arg: this.renderCExpr(expr, scope) }];
    if (type === 'array') {
      this.diagnostics.push({ line: expr.line, message: 'Arrays cannot be printed directly.', severity: 'warning' });
      return [{ format: '%g', arg: '0' }];
    }
    return [{ format: '%g', arg: this.renderCExpr(expr, scope) }];
  }

  private coutParts(expr: Expr, scope: CScope): string[] {
    if (expr.kind === 'binary' && expr.op === '+' && this.typeOf(expr, scope) === 'string') {
      return [...this.coutParts(expr.left, scope), ...this.coutParts(expr.right, scope)];
    }
    if (expr.kind === 'string') {
      return expr.value.length > 0 ? [escapeCString(expr.value)] : [];
    }
    if (expr.kind === 'call' && expr.name.toLowerCase() === 'str' && expr.args[0]) {
      return [this.renderCExpr(expr.args[0], scope)];
    }
    if (expr.kind === 'call' && expr.name.toLowerCase() === 'chr' && expr.args[0]) {
      return [`static_cast<char>(${this.renderCExpr(expr.args[0], scope)})`];
    }
    return [this.renderCExpr(expr, scope)];
  }

  private renderCReturn(statement: Extract<Statement, { kind: 'return' }>, scope: CScope): string[] {
    const line = (text: string): string => scope.indent + text;
    const returnType = scope.returnType;
    if (!statement.value) {
      if (scope.isMain) return [line('return 0;')];
      if (returnType === null) return [line('return;')];
      if (returnType === 'string') return [line(this.isCpp() ? 'return "";' : 'return "";')];
      if (returnType === 'bool') return [line('return false;')];
      return [line('return 0;')];
    }

    if (returnType === 'string') {
      if (this.isCpp()) {
        return [line(`return ${this.renderCExpr(statement.value, scope)};`)];
      }
      if (statement.value.kind === 'string') {
        return [line(`return ${escapeCString(statement.value.value)};`)];
      }
      if (statement.value.kind === 'var' && this.typeOf(statement.value, scope) === 'string') {
        this.diagnostics.push({
          line: statement.line,
          message: 'Returning a local string buffer from a C function can produce a dangling pointer.',
          severity: 'warning',
        });
        return [line(`return ${statement.value.name};`)];
      }
      const format = this.cStringFormat(statement.value, scope);
      return [
        line('{'),
        line('    static char lc_return_buffer[256];'),
        line(`    snprintf(lc_return_buffer, sizeof lc_return_buffer, "${format.format}", ${format.args.join(', ') || ''});`.replace(', );', ');')),
        line('    return lc_return_buffer;'),
        line('}'),
      ];
    }

    if (returnType === 'bool') {
      return [line(`return ${this.renderCExpr(statement.value, scope)};`)];
    }

    if (returnType === 'array') {
      this.diagnostics.push({ line: statement.line, message: 'Returning arrays from C/C++ functions is not supported.', severity: 'warning' });
      return [line('return 0;')];
    }

    return [line(`return ${this.renderCExpr(statement.value, scope)};`)];
  }

  private renderCIndex(index: Expr, scope: CScope): string {
    if (index.kind === 'number' && Number.isInteger(index.value) && index.value >= 0) {
      return String(index.value);
    }
    return `(int)(${this.renderCExpr(index, scope)})`;
  }

  private renderCExpr(expr: Expr, scope: CScope): string {
    switch (expr.kind) {
      case 'number':
        return formatNumber(expr.value);
      case 'string':
        return escapeCString(expr.value);
      case 'bool':
        return expr.value ? 'true' : 'false';
      case 'var':
        return expr.name;
      case 'unary':
        if (expr.op === '!') return `!(${this.renderCExpr(expr.operand, scope)})`;
        return `-(${this.renderCExpr(expr.operand, scope)})`;
      case 'binary':
        return this.renderCBinary(expr, scope);
      case 'call':
        return this.renderCCall(expr, scope);
      case 'index':
        return `${expr.name}[${this.renderCIndex(expr.index, scope)}]`;
      case 'array':
        return this.renderCArrayLiteral(expr, scope);
    }
  }

  private renderCBinary(expr: Extract<Expr, { kind: 'binary' }>, scope: CScope): string {
    const left = expr.left;
    const right = expr.right;
    const leftType = this.typeOf(left, scope);
    const rightType = this.typeOf(right, scope);

    if (expr.op === '+' && this.typeOf(expr, scope) === 'string') {
      if (this.isCpp()) {
        const l = this.coerceCppString(left, leftType, scope);
        const r = this.coerceCppString(right, rightType, scope);
        return `(${l} + ${r})`;
      }
      this.diagnostics.push({
        line: expr.line,
        message: 'String concatenation is only supported in output, string assignment and string returns for C.',
        severity: 'warning',
      });
      return '""';
    }

    if (
      (expr.op === '==' || expr.op === '!=' || expr.op === '<' || expr.op === '<=' || expr.op === '>' || expr.op === '>=') &&
      leftType === 'string' &&
      rightType === 'string'
    ) {
      if (this.isCpp()) {
        return `(${this.renderCExpr(left, scope)} ${expr.op} ${this.renderCExpr(right, scope)})`;
      }
      this.diagnostics.push({
        line: expr.line,
        message: 'C string comparison was lowered to strcmp().',
        severity: 'warning',
      });
      const comparison =
        expr.op === '==' ? '== 0' : expr.op === '!=' ? '!= 0' : expr.op === '<' ? '< 0' : expr.op === '<=' ? '<= 0' : expr.op === '>' ? '> 0' : '>= 0';
      return `(strcmp(${this.renderCExpr(left, scope)}, ${this.renderCExpr(right, scope)}) ${comparison})`;
    }

    if (expr.op === '%') {
      if (this.isCpp()) {
        return `std::fmod(${this.renderCExpr(left, scope)}, ${this.renderCExpr(right, scope)})`;
      }
      return `fmod(${this.renderCExpr(left, scope)}, ${this.renderCExpr(right, scope)})`;
    }

    return `(${this.renderCExpr(left, scope)} ${expr.op} ${this.renderCExpr(right, scope)})`;
  }

  private coerceCppString(expr: Expr, type: ValueType, scope: CScope): string {
    const rendered = this.renderCExpr(expr, scope);
    if (type === 'string') return rendered;
    this.needsCppStringHelper = true;
    return `lc_str(${rendered})`;
  }

  private renderCCall(call: Extract<Expr, { kind: 'call' }>, scope: CScope): string {
    const lower = call.name.toLowerCase();
    const args = call.args.map((arg) => this.renderCExpr(arg, scope));
    const fn = resolveFunction(call.name, this.info.functions);
    if (fn) return `${fn.name}(${args.join(', ')})`;

    if (lower === 'str') {
      if (this.isCpp()) {
        this.needsCppStringHelper = true;
        return `lc_str(${args[0] ?? '0'})`;
      }
      this.diagnostics.push({
        line: call.line,
        message: 'str() outside an output/string-assignment context is not supported in C.',
        severity: 'warning',
      });
      return '""';
    }
    if (lower === 'chr') {
      return this.isCpp() ? `static_cast<char>(${args[0] ?? '0'})` : `(char)(${args[0] ?? '0'})`;
    }
    if (lower === 'int') {
      return `(int)(${args[0] ?? '0'})`;
    }
    if (lower === 'float') {
      return `(double)(${args[0] ?? '0'})`;
    }
    if (lower === 'bool') {
      return `((${args[0] ?? '0'}) != 0)`;
    }
    if (lower === 'pow') {
      return this.isCpp() ? `std::pow(${args.join(', ')})` : `pow(${args.join(', ')})`;
    }
    if (lower === 'sqrt') {
      return this.isCpp() ? `std::sqrt(${args[0] ?? '0'})` : `sqrt(${args[0] ?? '0'})`;
    }
    if (lower === 'floor' || lower === 'ceil' || lower === 'round' || lower === 'sin' || lower === 'cos' || lower === 'tan' || lower === 'log' || lower === 'log10' || lower === 'exp') {
      return this.isCpp() ? `std::${lower}(${args[0] ?? '0'})` : `${lower}(${args[0] ?? '0'})`;
    }
    if (lower === 'fabs' || lower === 'abs') {
      return this.isCpp() ? `std::fabs(${args[0] ?? '0'})` : `fabs(${args[0] ?? '0'})`;
    }
    if (lower === 'min' || lower === 'max') {
      const base = lower === 'min' ? 'fmin' : 'fmax';
      if (args.length === 0) return '0';
      if (args.length === 1) return args[0];
      return this.isCpp()
        ? `std::${base}(${args[0]}, ${args[1]})`
        : `${base}(${args[0]}, ${args[1]})`;
    }
    if (lower === 'fmin' || lower === 'fmax') {
      return this.isCpp() ? `std::${lower}(${args.join(', ')})` : `${lower}(${args.join(', ')})`;
    }
    if (lower === 'len') {
      this.diagnostics.push({ line: call.line, message: 'len() is not supported in C/C++ generation.', severity: 'error' });
      return '0';
    }
    if (lower === 'input') {
      this.diagnostics.push({ line: call.line, message: 'input() inside an expression is not supported in C/C++.', severity: 'error' });
      return '0';
    }

    this.diagnostics.push({
      line: call.line,
      message: `Unsupported function "${call.name}" for C/C++ generation.`,
      severity: 'error',
    });
    return '0';
  }

  private renderCArrayLiteral(expr: Extract<Expr, { kind: 'array' }>, scope: CScope): string {
    const elementType = expr.elements[0] ? this.typeOf(expr.elements[0], scope) : 'number';
    const values = expr.elements.map((element) => this.renderCExpr(element, scope));
    const typeText = elementType === 'string' ? (this.isCpp() ? 'std::string' : 'const char *') : elementType === 'bool' ? 'bool' : 'double';
    if (this.isCpp()) {
      this.diagnostics.push({
        line: expr.line,
        message: 'Array literals in C++ expressions are generated as std::vector and may not match pointer parameters.',
        severity: 'warning',
      });
      return `std::vector<${typeText}>${values.length > 0 ? `{${values.join(', ')}}` : '{}'}`;
    }
    return `(${typeText}[])${values.length > 0 ? `{${values.join(', ')}}` : '{0}'}`;
  }
}

export function generate(program: Program, target: Language): GenerateResult {
  try {
    const generator = new Generator(program, target);
    return generator.generate();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown generation failure.';
    return {
      code: '',
      diagnostics: [{ line: 1, message: `Generation failed: ${message}`, severity: 'error' }],
    };
  }
}


