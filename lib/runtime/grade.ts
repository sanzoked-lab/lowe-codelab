/**
 * Lowe CodeLab — exercise grading on top of the safe interpreter.
 *
 * Each test case is executed independently with its own inputs, then compared
 * against the expected stdout and optional final-variable assertions. Hidden
 * tests are graded exactly like visible ones; the UI is responsible for
 * hiding their details.
 */

import type { Program } from '@/lib/lang/ast';
import { runProgram } from './interpreter';
import type {
  CellValue,
  GradeResult,
  TestCase,
  TestOutcome,
} from './types';

/* ------------------------------------------------------------------ */
/* Comparison helpers                                                  */
/* ------------------------------------------------------------------ */

function formatNumber(value: number): string {
  if (Number.isNaN(value)) return 'NaN';
  if (!Number.isFinite(value)) return value > 0 ? 'Infinity' : '-Infinity';
  if (Object.is(value, -0)) return '0';
  if (Number.isInteger(value)) return String(value);
  return String(value);
}

/** Render a value the same way for expected and actual sides. */
function stringifyValue(value: CellValue | string | number | boolean): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stringifyValue(item)).join(', ')}]`;
  }
  if (value === null) return 'null';
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return value;
}

function quote(text: string): string {
  return JSON.stringify(text);
}

function normalizeOutput(lines: string[]): string[] {
  const normalized = lines.map((line) => line.replace(/\s+$/, ''));
  while (normalized.length > 0 && normalized[normalized.length - 1] === '') {
    normalized.pop();
  }
  return normalized;
}

function outputMismatch(expected: string[], actual: string[]): string | null {
  const shared = Math.min(expected.length, actual.length);
  for (let index = 0; index < shared; index += 1) {
    if (expected[index] !== actual[index]) {
      return `Line ${index + 1}: expected ${quote(expected[index])} but got ${quote(actual[index])}`;
    }
  }
  if (actual.length > expected.length) {
    return `Unexpected extra output on line ${expected.length + 1}: ${quote(actual[expected.length])}`;
  }
  if (expected.length > actual.length) {
    return `Missing expected output on line ${actual.length + 1}: ${quote(expected[actual.length])}`;
  }
  return null;
}

function variableMismatch(
  expectedVariables: Record<string, string | number | boolean>,
  actualVariables: Record<string, CellValue>,
): string | null {
  for (const [name, expected] of Object.entries(expectedVariables)) {
    if (!Object.prototype.hasOwnProperty.call(actualVariables, name)) {
      return `Variable ${quote(name)} is missing (expected ${quote(stringifyValue(expected))})`;
    }
    const actual = actualVariables[name];
    if (stringifyValue(actual) !== stringifyValue(expected)) {
      return `Variable ${quote(name)}: expected ${quote(stringifyValue(expected))} but got ${quote(stringifyValue(actual))}`;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export function gradeProgram(program: Program, tests: TestCase[]): GradeResult {
  if (tests.length === 0) {
    return {
      passed: false,
      score: 0,
      outcomes: [
        {
          testId: 'none',
          name: 'No tests configured',
          passed: false,
          expected: [],
          actual: [],
          message: 'No tests configured',
        },
      ],
    };
  }

  const outcomes: TestOutcome[] = [];

  for (const test of tests) {
    const expected = normalizeOutput(test.expectedOutput);
    let actual: string[] = [];
    let message: string | null = null;

    try {
      const result = runProgram(program, { inputs: test.inputs });
      actual = normalizeOutput(result.output);

      if (!result.ok) {
        const location =
          result.errorLine !== null ? ` on line ${result.errorLine}` : '';
        message = `Runtime error${location}: ${result.error ?? 'unknown error'}`;
      } else {
        message = outputMismatch(expected, actual);
      }

      if (message === null && test.expectedVariables) {
        message = variableMismatch(test.expectedVariables, result.variables);
      }
    } catch (error) {
      message = `Runtime error: ${error instanceof Error ? error.message : String(error)}`;
    }

    const passed = message === null;
    outcomes.push({
      testId: test.id,
      name: test.name,
      passed,
      expected,
      actual,
      message: passed ? 'Passed' : (message as string),
    });
  }

  const passedCount = outcomes.filter((outcome) => outcome.passed).length;
  const total = outcomes.length;

  return {
    passed: passedCount === total,
    score: Math.round((100 * passedCount) / total),
    outcomes,
  };
}
