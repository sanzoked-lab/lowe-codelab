import { describe, expect, it } from 'vitest';

import type { Expr, Program, Statement } from '@/lib/lang/ast';
import { gradeProgram } from '@/lib/runtime/grade';
import type { TestCase } from '@/lib/runtime/types';

/* ------------------------------------------------------------------ */
/* AST builders                                                        */
/* ------------------------------------------------------------------ */

const num = (value: number, line = 1): Expr => ({ kind: 'number', value, line });
const variable = (name: string, line = 1): Expr => ({ kind: 'var', name, line });

const inputStmt = (name: string, line = 1): Statement => ({
  kind: 'input',
  name,
  prompt: null,
  inputType: 'number',
  line,
});

const declareStmt = (
  name: string,
  init: Expr | null,
  line = 1,
): Statement => ({
  kind: 'declare',
  name,
  varType: 'number',
  init,
  line,
});

const assignStmt = (name: string, value: Expr, line = 1): Statement => ({
  kind: 'assign',
  target: { kind: 'variable', name },
  op: '=',
  value,
  line,
});

const outputStmt = (values: Expr[], line = 1): Statement => ({
  kind: 'output',
  values,
  line,
});

const program = (body: Statement[]): Program => ({
  language: 'pseudocode',
  body,
  functions: [],
});

/** INPUT a; INPUT b; DECLARE sum; sum = a + b; PRINT sum */
const sumProgram = program([
  inputStmt('a', 1),
  inputStmt('b', 2),
  declareStmt('sum', num(0), 3),
  assignStmt(
    'sum',
    {
      kind: 'binary',
      op: '+',
      left: variable('a'),
      right: variable('b'),
      line: 4,
    },
    4,
  ),
  outputStmt([variable('sum')], 5),
]);

const testCase = (overrides: Partial<TestCase> & Pick<TestCase, 'id'>): TestCase => ({
  id: overrides.id,
  name: overrides.name ?? overrides.id,
  inputs: overrides.inputs ?? [],
  expectedOutput: overrides.expectedOutput ?? [],
  expectedVariables: overrides.expectedVariables,
  hidden: overrides.hidden,
});

/* ------------------------------------------------------------------ */
/* Output comparison                                                   */
/* ------------------------------------------------------------------ */

describe('gradeProgram — output comparison', () => {
  it('grades passing and failing outputs and computes the score', () => {
    const result = gradeProgram(sumProgram, [
      testCase({
        id: 't1',
        name: '4 + 7',
        inputs: ['4', '7'],
        expectedOutput: ['11'],
      }),
      testCase({
        id: 't2',
        name: '1 + 2',
        inputs: ['1', '2'],
        expectedOutput: ['3'],
      }),
      testCase({
        id: 't3',
        name: 'wrong expectation',
        inputs: ['1', '1'],
        expectedOutput: ['3'],
      }),
    ]);

    expect(result.passed).toBe(false);
    expect(result.score).toBe(67);
    expect(result.outcomes).toHaveLength(3);
    expect(result.outcomes.map((outcome) => outcome.passed)).toEqual([
      true,
      true,
      false,
    ]);
    expect(result.outcomes[2].message).toBe('Line 1: expected "3" but got "2"');
    expect(result.outcomes[0].message).toBe('Passed');
    expect(result.outcomes[0].expected).toEqual(['11']);
    expect(result.outcomes[0].actual).toEqual(['11']);
  });

  it('returns 100 and passed when every test passes', () => {
    const result = gradeProgram(sumProgram, [
      testCase({ id: 'a', inputs: ['2', '3'], expectedOutput: ['5'] }),
      testCase({ id: 'b', inputs: ['-4', '9'], expectedOutput: ['5'] }),
    ]);

    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
    expect(result.outcomes.every((outcome) => outcome.message === 'Passed')).toBe(
      true,
    );
  });

  it('ignores trailing whitespace and trailing blank output lines', () => {
    const result = gradeProgram(sumProgram, [
      testCase({
        id: 'spaces',
        inputs: ['4', '7'],
        expectedOutput: ['11   ', ''],
      }),
    ]);

    expect(result.passed).toBe(true);
    expect(result.outcomes[0].actual).toEqual(['11']);
  });

  it('reports missing and extra lines concisely', () => {
    const twoLines = program([
      outputStmt([num(1)], 1),
      outputStmt([num(2)], 2),
    ]);

    const missing = gradeProgram(twoLines, [
      testCase({ id: 'missing', expectedOutput: ['1', '2', '3'] }),
    ]);
    expect(missing.outcomes[0].message).toBe(
      'Missing expected output on line 3: "3"',
    );

    const extra = gradeProgram(twoLines, [
      testCase({ id: 'extra', expectedOutput: ['1'] }),
    ]);
    expect(extra.outcomes[0].message).toBe(
      'Unexpected extra output on line 2: "2"',
    );
  });
});

/* ------------------------------------------------------------------ */
/* Variable assertions                                                 */
/* ------------------------------------------------------------------ */

describe('gradeProgram — variable assertions', () => {
  it('matches numbers, numeric strings and booleans by formatted value', () => {
    const result = gradeProgram(sumProgram, [
      testCase({
        id: 'vars',
        inputs: ['4', '7'],
        expectedOutput: ['11'],
        expectedVariables: { sum: 11, a: '4', b: 7 },
      }),
    ]);

    expect(result.passed).toBe(true);
    expect(result.outcomes[0].passed).toBe(true);
  });

  it('explains the first variable mismatch', () => {
    const result = gradeProgram(sumProgram, [
      testCase({
        id: 'bad-var',
        inputs: ['4', '7'],
        expectedOutput: ['11'],
        expectedVariables: { missing: 1 },
      }),
      testCase({
        id: 'bad-value',
        inputs: ['4', '7'],
        expectedOutput: ['11'],
        expectedVariables: { sum: 10 },
      }),
    ]);

    expect(result.outcomes[0].passed).toBe(false);
    expect(result.outcomes[0].message).toBe(
      'Variable "missing" is missing (expected "1")',
    );
    expect(result.outcomes[1].passed).toBe(false);
    expect(result.outcomes[1].message).toBe(
      'Variable "sum": expected "10" but got "11"',
    );
  });

  it('fails a test whose program errors even when the output matches', () => {
    const errorProgram = program([
      outputStmt([num(1)], 1),
      assignStmt(
        'x',
        { kind: 'binary', op: '/', left: num(1), right: num(0), line: 2 },
        2,
      ),
    ]);

    const result = gradeProgram(errorProgram, [
      testCase({ id: 'err', expectedOutput: ['1'] }),
    ]);

    expect(result.passed).toBe(false);
    expect(result.outcomes[0].message).toBe(
      'Runtime error on line 2: Division by zero',
    );
  });
});

/* ------------------------------------------------------------------ */
/* Hidden tests and empty suites                                       */
/* ------------------------------------------------------------------ */

describe('gradeProgram — hidden tests and empty suites', () => {
  it('grades hidden tests exactly like visible tests', () => {
    const result = gradeProgram(sumProgram, [
      testCase({
        id: 'visible',
        inputs: ['1', '2'],
        expectedOutput: ['3'],
      }),
      testCase({
        id: 'hidden-ok',
        name: 'secret pass',
        inputs: ['5', '6'],
        expectedOutput: ['11'],
        hidden: true,
      }),
      testCase({
        id: 'hidden-bad',
        name: 'secret fail',
        inputs: ['5', '6'],
        expectedOutput: ['12'],
        hidden: true,
      }),
    ]);

    expect(result.outcomes).toHaveLength(3);
    expect(result.outcomes.map((outcome) => outcome.testId)).toEqual([
      'visible',
      'hidden-ok',
      'hidden-bad',
    ]);
    expect(result.outcomes.map((outcome) => outcome.passed)).toEqual([
      true,
      true,
      false,
    ]);
    expect(result.score).toBe(67);
    expect(result.passed).toBe(false);
  });

  it('handles an empty test suite', () => {
    const result = gradeProgram(sumProgram, []);

    expect(result.passed).toBe(false);
    expect(result.score).toBe(0);
    expect(result.outcomes).toHaveLength(1);
    expect(result.outcomes[0].message).toBe('No tests configured');
    expect(result.outcomes[0].passed).toBe(false);
  });
});
