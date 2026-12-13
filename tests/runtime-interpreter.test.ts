import { describe, expect, it } from 'vitest';

import type {
  AssignOp,
  AssignTarget,
  BinaryOp,
  Expr,
  FunctionDef,
  Param,
  Program,
  Statement,
  UnaryOp,
  ValueType,
} from '@/lib/lang/ast';
import { runProgram } from '@/lib/runtime/interpreter';

/* ------------------------------------------------------------------ */
/* AST builders (tests construct IR directly; no parser dependency)   */
/* ------------------------------------------------------------------ */

const num = (value: number, line = 1): Expr => ({ kind: 'number', value, line });
const str = (value: string, line = 1): Expr => ({ kind: 'string', value, line });
const bool = (value: boolean, line = 1): Expr => ({ kind: 'bool', value, line });
const variable = (name: string, line = 1): Expr => ({ kind: 'var', name, line });

const binary = (op: BinaryOp, left: Expr, right: Expr, line = 1): Expr => ({
  kind: 'binary',
  op,
  left,
  right,
  line,
});

const unary = (op: UnaryOp, operand: Expr, line = 1): Expr => ({
  kind: 'unary',
  op,
  operand,
  line,
});

const callExpr = (name: string, args: Expr[], line = 1): Expr => ({
  kind: 'call',
  name,
  args,
  line,
});

const indexExpr = (name: string, index: Expr, line = 1): Expr => ({
  kind: 'index',
  name,
  index,
  line,
});

const arrayExpr = (elements: Expr[], line = 1): Expr => ({
  kind: 'array',
  elements,
  line,
});

const declareStmt = (
  name: string,
  varType: ValueType,
  init: Expr | null,
  line = 1,
): Statement => ({ kind: 'declare', name, varType, init, line });

const assignStmt = (
  target: AssignTarget,
  op: AssignOp,
  value: Expr,
  line = 1,
): Statement => ({ kind: 'assign', target, op, value, line });

const inputStmt = (
  name: string,
  inputType: ValueType,
  prompt: string | null = null,
  line = 1,
): Statement => ({ kind: 'input', name, prompt, inputType, line });

const outputStmt = (values: Expr[], line = 1): Statement => ({
  kind: 'output',
  values,
  line,
});

const ifStmt = (
  branches: Array<{ condition: Expr; body: Statement[] }>,
  elseBody: Statement[] | null = null,
  line = 1,
): Statement => ({ kind: 'if', branches, elseBody, line });

const whileStmt = (
  condition: Expr,
  body: Statement[],
  line = 1,
): Statement => ({ kind: 'while', condition, body, line });

const forRangeStmt = (
  loopVariable: string,
  start: Expr,
  end: Expr,
  step: Expr | null,
  inclusive: boolean,
  body: Statement[],
  line = 1,
): Statement => ({
  kind: 'forRange',
  variable: loopVariable,
  start,
  end,
  step,
  inclusive,
  body,
  line,
});

const forCStmt = (
  init: Statement | null,
  condition: Expr | null,
  update: Statement | null,
  body: Statement[],
  line = 1,
): Statement => ({ kind: 'forC', init, condition, update, body, line });

const returnStmt = (value: Expr | null, line = 1): Statement => ({
  kind: 'return',
  value,
  line,
});

const breakStmt = (line = 1): Statement => ({ kind: 'break', line });
const continueStmt = (line = 1): Statement => ({ kind: 'continue', line });
const exprStmt = (expr: Expr, line = 1): Statement => ({
  kind: 'expr',
  expr,
  line,
});

const param = (name: string, type: ValueType = 'number'): Param => ({
  name,
  type,
});

const func = (
  name: string,
  params: Param[],
  body: Statement[],
  line = 1,
): FunctionDef => ({
  kind: 'function',
  name,
  params,
  returns: null,
  body,
  line,
});

const program = (
  body: Statement[],
  functions: FunctionDef[] = [],
): Program => ({ language: 'pseudocode', body, functions });

const asVariable = (name: string): AssignTarget => ({ kind: 'variable', name });

/* ------------------------------------------------------------------ */
/* 1. Sum of two inputs                                                */
/* ------------------------------------------------------------------ */

describe('interpreter — inputs, variables and output', () => {
  it('reads two inputs, assigns the sum and prints it', () => {
    const p = program([
      inputStmt('a', 'number', null, 1),
      inputStmt('b', 'number', null, 2),
      declareStmt('sum', 'number', num(0), 3),
      assignStmt(asVariable('sum'), '=', binary('+', variable('a'), variable('b')), 4),
      outputStmt([variable('sum')], 5),
    ]);

    const result = runProgram(p, { inputs: ['4', '7'] });

    expect(result.ok).toBe(true);
    expect(result.error).toBeNull();
    expect(result.errorLine).toBeNull();
    expect(result.output).toEqual(['11']);
    expect(result.variables).toEqual({ a: 4, b: 7, sum: 11 });

    const kinds = result.steps.map((step) => step.kind);
    expect(kinds).toContain('input');
    expect(kinds).toContain('declare');
    expect(kinds).toContain('assign');
    expect(kinds).toContain('output');
    expect(kinds).toContain('done');

    const assignStep = result.steps.find((step) => step.kind === 'assign');
    expect(assignStep?.description).toBe('sum = a + b  →  11');
    expect(assignStep?.line).toBe(4);
    expect(assignStep?.variables).toEqual({ a: 4, b: 7, sum: 11 });
    expect(assignStep?.output).toEqual([]);

    const outputStep = result.steps.find((step) => step.kind === 'output');
    expect(outputStep?.output).toEqual(['11']);

    const done = result.steps[result.steps.length - 1];
    expect(done.kind).toBe('done');
    expect(done.description).toBe('Program finished');
    expect(done.variables).toEqual({ a: 4, b: 7, sum: 11 });
    expect(result.steps.map((step) => step.index)).toEqual(
      result.steps.map((_, index) => index),
    );
  });

  it('joins multiple PRINT values with one space and formats values', () => {
    const p = program([
      outputStmt([str('n =', 1), num(4, 1), bool(true, 1)], 1),
      outputStmt([num(4.5, 2), num(-0, 2), arrayExpr([num(1), num(2), num(3)])], 2),
    ]);

    const result = runProgram(p);

    expect(result.output).toEqual(['n = 4 true', '4.5 0 [1, 2, 3]']);
  });

  it('keeps string inputs raw and records prompts only in the step description', () => {
    const p = program([
      inputStmt('name', 'string', 'What is your name?', 1),
      outputStmt([str('Hello'), variable('name')], 2),
    ]);

    const result = runProgram(p, { inputs: ['  Ada  '] });

    expect(result.output).toEqual(['Hello   Ada  ']);
    expect(result.variables.name).toBe('  Ada  ');
    const inputStep = result.steps.find((step) => step.kind === 'input');
    expect(inputStep?.description).toContain('What is your name?');
  });
});

/* ------------------------------------------------------------------ */
/* 2. Factorial loop                                                   */
/* ------------------------------------------------------------------ */

describe('interpreter — for loops', () => {
  it('computes 5! with an inclusive forRange and snapshots the final state', () => {
    const p = program([
      declareStmt('n', 'number', num(5), 1),
      declareStmt('result', 'number', num(1), 2),
      forRangeStmt(
        'i',
        num(1),
        variable('n'),
        null,
        true,
        [
          assignStmt(
            asVariable('result'),
            '=',
            binary('*', variable('result'), variable('i')),
            4,
          ),
        ],
        3,
      ),
      outputStmt([variable('result')], 6),
    ]);

    const result = runProgram(p);

    expect(result.ok).toBe(true);
    expect(result.output).toEqual(['120']);
    expect(result.variables.result).toBe(120);
    expect(result.variables.i).toBe(6);

    const loopSteps = result.steps.filter((step) => step.kind === 'loop');
    expect(loopSteps).toHaveLength(5);
    expect(loopSteps[0].description).toBe('FOR i = 1 TO 5 (iteration 1)');
    expect(loopSteps[4].description).toBe('FOR i = 1 TO 5 (iteration 5)');
    expect(loopSteps[4].variables.result).toBe(24);

    const done = result.steps[result.steps.length - 1];
    expect(done.kind).toBe('done');
    expect(done.variables.result).toBe(120);
  });

  it('honours inclusive vs exclusive bounds and negative steps', () => {
    const inclusive = program([
      forRangeStmt('i', num(1), num(3), null, true, [outputStmt([variable('i')])]),
    ]);
    const exclusive = program([
      forRangeStmt('i', num(1), num(4), null, false, [outputStmt([variable('i')])]),
    ]);
    const descending = program([
      forRangeStmt(
        'i',
        num(5),
        num(1),
        unary('-', num(1)),
        true,
        [outputStmt([variable('i')])],
      ),
    ]);

    expect(runProgram(inclusive).output).toEqual(['1', '2', '3']);
    expect(runProgram(exclusive).output).toEqual(['1', '2', '3']);
    expect(runProgram(descending).output).toEqual(['5', '4', '3', '2', '1']);
  });

  it('supports the C-style for loop, including continue and break', () => {
    const p = program([
      forCStmt(
        declareStmt('i', 'number', num(0)),
        binary('<', variable('i'), num(6)),
        assignStmt(asVariable('i'), '=', binary('+', variable('i'), num(1))),
        [
          ifStmt(
            [{ condition: binary('==', variable('i'), num(2)), body: [continueStmt()] }],
            null,
            3,
          ),
          ifStmt(
            [{ condition: binary('>', variable('i'), num(4)), body: [breakStmt()] }],
            null,
            4,
          ),
          outputStmt([variable('i')], 5),
        ],
        2,
      ),
    ]);

    const result = runProgram(p);

    expect(result.ok).toBe(true);
    expect(result.output).toEqual(['0', '1', '3', '4']);
    expect(result.steps.some((step) => step.description === 'BREAK')).toBe(true);
    expect(result.steps.some((step) => step.description === 'CONTINUE')).toBe(true);
  });

  it('rejects a zero step', () => {
    const p = program([
      forRangeStmt('i', num(1), num(3), num(0), true, [outputStmt([variable('i')])], 2),
    ]);

    const result = runProgram(p);

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/step cannot be 0/i);
    expect(result.errorLine).toBe(2);
  });
});

/* ------------------------------------------------------------------ */
/* 3. while, break and continue                                        */
/* ------------------------------------------------------------------ */

describe('interpreter — while loops', () => {
  it('stops on break and skips with continue', () => {
    const p = program([
      declareStmt('i', 'number', num(0), 1),
      whileStmt(
        binary('<', variable('i'), num(10)),
        [
          assignStmt(asVariable('i'), '=', binary('+', variable('i'), num(1)), 4),
          ifStmt(
            [{ condition: binary('==', variable('i'), num(3)), body: [continueStmt(5)] }],
            null,
            5,
          ),
          ifStmt(
            [{ condition: binary('==', variable('i'), num(6)), body: [breakStmt(6)] }],
            null,
            6,
          ),
          outputStmt([variable('i')], 7),
        ],
        3,
      ),
      outputStmt([str('done')], 9),
    ]);

    const result = runProgram(p);

    expect(result.ok).toBe(true);
    expect(result.output).toEqual(['1', '2', '4', '5', 'done']);
    expect(result.variables.i).toBe(6);

    const firstLoop = result.steps.find((step) => step.kind === 'loop');
    expect(firstLoop?.description).toBe('WHILE i < 10 → true');
    expect(
      result.steps.some((step) => step.description === 'WHILE i < 10 → false'),
    ).toBe(false);
  });

  it('applies pseudocode truthiness', () => {
    const cases: Array<[Expr, boolean]> = [
      [num(0), false],
      [str(''), false],
      [bool(false), false],
      [arrayExpr([]), false],
      [num(1), true],
      [str('x'), true],
      [arrayExpr([num(0)]), true],
    ];

    for (const [condition, expected] of cases) {
      const p = program([
        ifStmt([{ condition, body: [outputStmt([str('yes')])] }], [outputStmt([str('no')])]),
      ]);
      expect(runProgram(p).output).toEqual([expected ? 'yes' : 'no']);
    }
  });

  it('short-circuits && and ||', () => {
    const p = program([
      outputStmt([binary('&&', bool(false), callExpr('missing', []))], 1),
      outputStmt([binary('||', bool(true), callExpr('missing', []))], 2),
    ]);

    const result = runProgram(p);

    expect(result.ok).toBe(true);
    expect(result.output).toEqual(['false', 'true']);
  });
});

/* ------------------------------------------------------------------ */
/* 4. if / else-if chain                                               */
/* ------------------------------------------------------------------ */

describe('interpreter — conditionals', () => {
  const chain = program([
    inputStmt('x', 'number', null, 1),
    ifStmt(
      [
        {
          condition: binary('>', variable('x'), num(10)),
          body: [outputStmt([str('A')], 3)],
        },
        {
          condition: binary('>', variable('x'), num(5)),
          body: [outputStmt([str('B')], 5)],
        },
      ],
      [outputStmt([str('C')], 7)],
      2,
    ),
  ]);

  it('walks the truth table of an else-if chain', () => {
    expect(runProgram(chain, { inputs: ['11'] }).output).toEqual(['A']);
    expect(runProgram(chain, { inputs: ['7'] }).output).toEqual(['B']);
    expect(runProgram(chain, { inputs: ['3'] }).output).toEqual(['C']);
  });

  it('describes every condition it evaluated', () => {
    const result = runProgram(chain, { inputs: ['7'] });
    const condition = result.steps.find((step) => step.kind === 'condition');
    expect(condition?.description).toBe(
      'IF x > 10 → false, ELSE IF x > 5 → true',
    );
    expect(condition?.line).toBe(2);
  });
});

/* ------------------------------------------------------------------ */
/* 5. Functions, recursion and local scope                             */
/* ------------------------------------------------------------------ */

describe('interpreter — functions', () => {
  const factorialFunction = func(
    'factorial',
    [param('n')],
    [
      ifStmt(
        [{ condition: binary('<=', variable('n'), num(1)), body: [returnStmt(num(1), 11)] }],
        null,
        10,
      ),
      returnStmt(
        binary('*', variable('n'), callExpr('factorial', [binary('-', variable('n'), num(1))])),
        12,
      ),
    ],
    9,
  );

  it('calls a user function and isolates its parameters from globals', () => {
    const p = program(
      [
        declareStmt('n', 'number', num(99), 1),
        declareStmt('fact', 'number', callExpr('factorial', [num(5)]), 2),
        outputStmt([variable('fact')], 3),
        outputStmt([variable('n')], 4),
      ],
      [factorialFunction],
    );

    const result = runProgram(p);

    expect(result.ok).toBe(true);
    expect(result.output).toEqual(['120', '99']);
    expect(result.variables).toEqual({ n: 99, fact: 120 });
    expect(result.variables).not.toHaveProperty('factorial');
  });

  it('exposes call depth and a call stack for recursive calls', () => {
    const result = runProgram(
      program([outputStmt([callExpr('factorial', [num(4)])], 1)], [factorialFunction]),
    );

    expect(result.output).toEqual(['24']);
    const deepest = result.steps.reduce(
      (best, step) => (step.callStack.length > best.callStack.length ? step : best),
      result.steps[0],
    );
    expect(deepest.callStack[0]).toBe('factorial');
    expect(deepest.callStack.length).toBeGreaterThanOrEqual(3);
    expect(deepest.depth).toBeGreaterThan(0);
  });

  it('keeps function locals out of the global variable map', () => {
    const p = program(
      [
        declareStmt('temp', 'number', num(1), 1),
        declareStmt('answer', 'number', callExpr('makeTemp', []), 2),
        outputStmt([variable('temp')], 3),
        outputStmt([variable('answer')], 4),
      ],
      [
        func(
          'makeTemp',
          [],
          [
            declareStmt('temp', 'number', num(42), 10),
            returnStmt(variable('temp'), 11),
          ],
          9,
        ),
      ],
    );

    const result = runProgram(p);

    expect(result.output).toEqual(['1', '42']);
    expect(result.variables).toEqual({ temp: 1, answer: 42 });
  });

  it('returns null when a function falls through or returns without a value', () => {
    const p = program(
      [
        declareStmt('a', 'any', callExpr('nothing', []), 1),
        declareStmt('b', 'any', callExpr('bareReturn', []), 2),
        outputStmt([variable('a'), variable('b')], 3),
      ],
      [
        func('nothing', [], [], 10),
        func('bareReturn', [], [returnStmt(null, 20)], 19),
      ],
    );

    const result = runProgram(p);

    expect(result.ok).toBe(true);
    expect(result.output).toEqual(['null null']);
    expect(result.variables).toEqual({ a: null, b: null });
  });

  it('emits a call step for an expression statement that calls a function', () => {
    const p = program(
      [exprStmt(callExpr('factorial', [num(3)]), 2)],
      [factorialFunction],
    );

    const step = runProgram(p).steps.find((entry) => entry.kind === 'call');
    expect(step?.description).toBe('CALL factorial(3)  →  6');
  });
});

/* ------------------------------------------------------------------ */
/* 6. Arrays and indexing                                              */
/* ------------------------------------------------------------------ */

describe('interpreter — arrays and indexing', () => {
  const arrayProgram = program([
    declareStmt('a', 'array', arrayExpr([num(1), num(2), num(3)]), 1),
    outputStmt([variable('a')], 2),
    outputStmt([callExpr('len', [variable('a')])], 3),
    assignStmt({ kind: 'index', name: 'a', index: num(1) }, '=', num(5), 4),
    outputStmt([variable('a')], 5),
    outputStmt([indexExpr('a', num(2))], 6),
    declareStmt('s', 'string', str('abc'), 7),
    outputStmt([indexExpr('s', num(1))], 8),
  ]);

  it('creates literals, reads/writes elements, calls len and indexes strings', () => {
    const result = runProgram(arrayProgram);

    expect(result.ok).toBe(true);
    expect(result.output).toEqual([
      '[1, 2, 3]',
      '3',
      '[1, 5, 3]',
      '3',
      'b',
    ]);
    expect(result.variables.a).toEqual([1, 5, 3]);
  });

  it('shares array references between variables', () => {
    const p = program([
      declareStmt('a', 'array', arrayExpr([num(1), num(2)]), 1),
      declareStmt('b', 'array', variable('a'), 2),
      assignStmt({ kind: 'index', name: 'b', index: num(0) }, '=', num(9), 3),
      outputStmt([indexExpr('a', num(0))], 4),
    ]);

    const result = runProgram(p);

    expect(result.output).toEqual(['9']);
    expect(result.variables.a).toEqual([9, 2]);
    expect(result.variables.b).toEqual([9, 2]);
  });

  it('reports out-of-range reads with the failing line', () => {
    const p = program([
      declareStmt('a', 'array', arrayExpr([num(1), num(2), num(3)]), 1),
      outputStmt([indexExpr('a', num(5), 2)], 2),
    ]);

    const result = runProgram(p);

    expect(result.ok).toBe(false);
    expect(result.errorLine).toBe(2);
    expect(result.error).toMatch(/out of range/i);
    expect(result.steps[result.steps.length - 1].kind).toBe('error');
  });

  it('refuses to mutate strings', () => {
    const p = program([
      declareStmt('s', 'string', str('abc'), 1),
      assignStmt({ kind: 'index', name: 's', index: num(0) }, '=', str('z'), 2),
    ]);

    const result = runProgram(p);

    expect(result.ok).toBe(false);
    expect(result.errorLine).toBe(2);
    expect(result.error).toMatch(/immutable/i);
  });
});

/* ------------------------------------------------------------------ */
/* 7. Builtins and runtime errors                                      */
/* ------------------------------------------------------------------ */

describe('interpreter — builtins', () => {
  it('formats the results of every builtin', () => {
    const p = program([
      outputStmt([callExpr('len', [str('hello')])], 1),
      outputStmt([callExpr('str', [num(4.5)])], 2),
      outputStmt([callExpr('int', [num(3.9)]), callExpr('int', [num(-3.9)])], 3),
      outputStmt([callExpr('float', [str('2.5')])], 4),
      outputStmt([callExpr('abs', [num(-4)])], 5),
      outputStmt([callExpr('sqrt', [num(9)])], 6),
      outputStmt([callExpr('pow', [num(2), num(10)])], 7),
      outputStmt([callExpr('min', [num(3), num(1), num(2)])], 8),
      outputStmt([callExpr('max', [arrayExpr([num(4), num(9), num(2)])])], 9),
      outputStmt([callExpr('round', [num(2.5)])], 10),
      outputStmt([callExpr('floor', [num(2.9)])], 11),
      outputStmt([callExpr('ceil', [num(2.1)])], 12),
    ]);

    const result = runProgram(p);

    expect(result.ok).toBe(true);
    expect(result.output).toEqual([
      '5',
      '4.5',
      '3 -3',
      '2.5',
      '4',
      '3',
      '1024',
      '1',
      '9',
      '3',
      '2',
      '3',
    ]);
  });

  it('normalizes negative modulo like Python', () => {
    const p = program([
      outputStmt([binary('%', num(-7), num(3))], 1),
      outputStmt([binary('%', num(7), num(-3))], 2),
    ]);

    expect(runProgram(p).output).toEqual(['2', '-2']);
  });
});

describe('interpreter — runtime errors', () => {
  it('rejects a negative square root with the line', () => {
    const result = runProgram(
      program([outputStmt([callExpr('sqrt', [num(-1)], 2)], 2)]),
    );
    expect(result.ok).toBe(false);
    expect(result.errorLine).toBe(2);
    expect(result.error).toMatch(/negative/i);
  });

  it('rejects division by zero with the line', () => {
    const result = runProgram(
      program([
        declareStmt('a', 'number', num(1), 1),
        assignStmt(asVariable('a'), '=', binary('/', num(1), num(0), 2), 2),
      ]),
    );
    expect(result.ok).toBe(false);
    expect(result.errorLine).toBe(2);
    expect(result.error).toMatch(/division by zero/i);
  });

  it('rejects a non-numeric INPUT value', () => {
    const result = runProgram(
      program([inputStmt('n', 'number', null, 3)]),
      { inputs: ['abc'] },
    );
    expect(result.ok).toBe(false);
    expect(result.errorLine).toBe(3);
    expect(result.error).toBe('Expected a number for INPUT n but received "abc"');
  });

  it('rejects a missing INPUT value', () => {
    const result = runProgram(program([inputStmt('n', 'number', null, 3)]));
    expect(result.ok).toBe(false);
    expect(result.errorLine).toBe(3);
    expect(result.error).toMatch(/more inputs than were supplied/i);
  });

  it('rejects an unknown function', () => {
    const result = runProgram(program([exprStmt(callExpr('nope', [], 4), 4)]));
    expect(result.ok).toBe(false);
    expect(result.errorLine).toBe(4);
    expect(result.error).toBe('Unknown function "nope"');
  });

  it('rejects wrong builtin arity', () => {
    const result = runProgram(program([outputStmt([callExpr('len', [])], 1)]));
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/len expects 1 argument, received 0/);
  });

  it('reports assignment to an undeclared variable as a read error only', () => {
    const p = program([
      assignStmt(asVariable('created'), '=', num(7), 1),
      outputStmt([variable('created')], 2),
    ]);
    const result = runProgram(p);
    expect(result.ok).toBe(true);
    expect(result.output).toEqual(['7']);
    expect(result.variables.created).toBe(7);
  });

  it('keeps the error step even when capture is "changes"', () => {
    const p = program([assignStmt(asVariable('x'), '=', binary('/', num(1), num(0)), 2)]);
    const result = runProgram(p, { capture: 'changes' });
    expect(result.ok).toBe(false);
    expect(result.steps[result.steps.length - 1].kind).toBe('error');
  });
});

/* ------------------------------------------------------------------ */
/* 8. Step budget                                                      */
/* ------------------------------------------------------------------ */

describe('interpreter — step budget', () => {
  it('stops an infinite loop after maxSteps and reports the line', () => {
    const p = program([
      declareStmt('i', 'number', num(0), 1),
      whileStmt(
        bool(true),
        [assignStmt(asVariable('i'), '=', binary('+', variable('i'), num(1)), 3)],
        2,
      ),
    ]);

    const result = runProgram(p, { maxSteps: 50 });

    expect(result.ok).toBe(false);
    expect(result.error).toBe(
      'Execution stopped after 50 steps — possible infinite loop.',
    );
    expect(result.errorLine).toBe(3);
    expect(result.stepsExecuted).toBe(50);
    expect(result.steps[result.steps.length - 1].kind).toBe('error');
    expect(result.steps[result.steps.length - 1].description).toBe(result.error);
  });
});

/* ------------------------------------------------------------------ */
/* 10. Additional semantics                                            */
/* ------------------------------------------------------------------ */

describe('interpreter — additional semantics', () => {
  it('initialises declared variables from their type when no value is given', () => {
    const p = program([
      declareStmt('n', 'number', null, 1),
      declareStmt('text', 'string', null, 2),
      declareStmt('flag', 'bool', null, 3),
      declareStmt('items', 'array', null, 4),
      outputStmt([variable('n')], 5),
      outputStmt([variable('text')], 6),
      outputStmt([variable('flag')], 7),
      outputStmt([variable('items')], 8),
    ]);

    const result = runProgram(p);

    expect(result.output).toEqual(['0', '', 'false', '[]']);
    expect(result.variables).toEqual({ n: 0, text: '', flag: false, items: [] });
  });

  it('compares across types without throwing', () => {
    const p = program([
      outputStmt([binary('==', num(1), str('1'))], 1),
      outputStmt([binary('==', num(1), str('1.0'))], 2),
      outputStmt([binary('<', str('2'), str('10'))], 3),
      outputStmt([binary('<', str('2'), num(10))], 4),
      outputStmt([binary('!=', num(1), bool(true))], 5),
      outputStmt([binary('+', str('flag='), bool(true))], 6),
    ]);

    const result = runProgram(p);

    expect(result.ok).toBe(true);
    expect(result.output).toEqual(['true', 'true', 'false', 'true', 'false', 'flag=true']);
  });

  it('supports an exclusive loop with a negative step', () => {
    const p = program([
      forRangeStmt(
        'i',
        num(5),
        num(1),
        unary('-', num(1)),
        false,
        [outputStmt([variable('i')])],
      ),
    ]);

    expect(runProgram(p).output).toEqual(['5', '4', '3', '2']);
  });

  it('runs a forC loop with no condition until break', () => {
    const p = program([
      forCStmt(
        declareStmt('i', 'number', num(0)),
        null,
        assignStmt(asVariable('i'), '=', binary('+', variable('i'), num(1))),
        [
          outputStmt([variable('i')], 4),
          ifStmt(
            [{ condition: binary('>=', variable('i'), num(2)), body: [breakStmt(5)] }],
            null,
            5,
          ),
        ],
        2,
      ),
    ]);

    const result = runProgram(p);
    expect(result.output).toEqual(['0', '1', '2']);
    expect(result.variables.i).toBe(2);
  });

  it('reports a read of an undeclared variable with the line', () => {
    const result = runProgram(
      program([outputStmt([variable('missing', 2)], 2)]),
    );
    expect(result.ok).toBe(false);
    expect(result.errorLine).toBe(2);
    expect(result.error).toMatch(/not defined/i);
  });

  it('reports wrong user-function arity', () => {
    const p = program(
      [outputStmt([callExpr('add', [num(1)], 3)], 3)],
      [
        func(
          'add',
          [param('a'), param('b')],
          [returnStmt(binary('+', variable('a'), variable('b')), 10)],
          9,
        ),
      ],
    );

    const result = runProgram(p);
    expect(result.ok).toBe(false);
    expect(result.errorLine).toBe(3);
    expect(result.error).toMatch(/expects 2 arguments/i);
  });

  it('keeps the call stack and locals on an error step inside a function', () => {
    const p = program(
      [exprStmt(callExpr('explode', [], 2), 2)],
      [
        func(
          'explode',
          [],
          [
            declareStmt('local', 'number', num(7), 10),
            returnStmt(binary('/', num(1), num(0), 11), 11),
          ],
          9,
        ),
      ],
    );

    const result = runProgram(p);
    const errorStep = result.steps[result.steps.length - 1];

    expect(result.ok).toBe(false);
    expect(errorStep.kind).toBe('error');
    expect(errorStep.callStack).toEqual(['explode']);
    expect(errorStep.variables.local).toBe(7);
    expect(errorStep.depth).toBe(1);
  });

  it('stops runaway recursion at the call-depth limit', () => {
    const p = program(
      [exprStmt(callExpr('boom', [], 2), 2)],
      [func('boom', [], [returnStmt(callExpr('boom', [], 11), 11)], 10)],
    );

    const result = runProgram(p);
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/Maximum call depth of 100/i);
  });
});


describe('interpreter — trace snapshots', () => {
  it('deep-copies arrays and output so callers cannot corrupt later steps', () => {
    const p = program([
      declareStmt('a', 'array', arrayExpr([num(0)]), 1),
      forRangeStmt(
        'i',
        num(1),
        num(3),
        null,
        true,
        [assignStmt({ kind: 'index', name: 'a', index: num(0) }, '=', variable('i'), 4)],
        2,
      ),
      outputStmt([variable('a')], 6),
    ]);

    const result = runProgram(p);
    const indexAssignments = result.steps.filter(
      (step) => step.kind === 'assign' && Array.isArray(step.variables.a),
    );
    expect(indexAssignments).toHaveLength(3);

    (indexAssignments[0].variables.a as number[]).push(999);
    expect(indexAssignments[1].variables.a).toEqual([2]);
    expect(indexAssignments[2].variables.a).toEqual([3]);

    indexAssignments[1].output.push('corrupted');
    const done = result.steps[result.steps.length - 1];
    expect(done.output).toEqual(['[3]']);

    (result.variables.a as number[]).push(42);
    expect(done.variables.a).toEqual([3]);
  });

  it('capture "changes" drops unchanged steps but keeps the done step', () => {
    const p = program([
      declareStmt('i', 'number', num(0), 1),
      whileStmt(
        binary('<', variable('i'), num(2)),
        [assignStmt(asVariable('i'), '=', binary('+', variable('i'), num(1)), 3)],
        2,
      ),
    ]);

    const all = runProgram(p);
    const changes = runProgram(p, { capture: 'changes' });

    expect(changes.steps.length).toBeLessThan(all.steps.length);
    expect(changes.steps[changes.steps.length - 1].kind).toBe('done');
    expect(changes.steps[changes.steps.length - 1].description).toBe(
      'Program finished',
    );
    expect(changes.steps.map((step) => step.index)).toEqual(
      changes.steps.map((_, index) => index),
    );
  });
});
