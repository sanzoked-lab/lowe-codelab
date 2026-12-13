import { describe, expect, it } from 'vitest';

import { explainProgram } from '@/lib/ai/engine';

const CONCEPTS = [
  'variables',
  'input/output',
  'selection',
  'iteration',
  'functions',
  'arrays',
  'recursion',
  'string handling',
  'arithmetic',
];

describe('explainProgram', () => {
  it('explains a straight-line sum program with inputs, an output and constant time', () => {
    const source = ['// add two numbers', 'START', '  INPUT a', '  INPUT b', '  PRINT a + b', 'STOP'].join('\n');
    const result = explainProgram(source, 'pseudocode');

    expect(result.title.toLowerCase()).toContain('sum');
    expect(result.summary.toLowerCase()).toMatch(/read/);
    expect(result.summary.toLowerCase()).toMatch(/display/);
    expect(result.complexity.time).toBe('O(1)');
    expect(result.complexity.space).toBe('O(1)');
    expect(result.complexity.note.length).toBeGreaterThan(20);
    expect(result.steps.map((step) => step.line)).toEqual([2, 3, 4, 5, 6]);
    expect(result.steps.length).toBe(5);
    expect(result.concepts).toContain('input/output');
    expect(result.concepts).toContain('variables');
  });

  it('detects a single loop as O(n) with iteration and input/output concepts', () => {
    const source = ['START', '  INPUT n', '  FOR i = 1 TO n', '    PRINT i', '  ENDFOR', 'STOP'].join('\n');
    const result = explainProgram(source, 'pseudocode');

    expect(result.complexity.time).toBe('O(n)');
    expect(result.complexity.space).toBe('O(1)');
    expect(result.complexity.note.toLowerCase()).toMatch(/loop|linear/);
    expect(result.concepts).toContain('iteration');
    expect(result.concepts).toContain('input/output');
    expect(result.steps.some((step) => /displays/.test(step.text))).toBe(true);
    expect(result.steps.some((step) => /repeats/.test(step.text))).toBe(true);
  });

  it('detects nested loops as O(n²) and arrays as O(n) space', () => {
    const source = [
      'START',
      '  INPUT n',
      '  numbers = [1, 2, 3]',
      '  FOR i = 1 TO n',
      '    FOR j = 1 TO n',
      '      PRINT i * j',
      '    ENDFOR',
      '  ENDFOR',
      'STOP',
    ].join('\n');
    const result = explainProgram(source, 'pseudocode');

    expect(result.complexity.time).toBe('O(n²)');
    expect(result.complexity.space).toBe('O(n)');
    expect(result.concepts).toContain('arrays');
    expect(result.title.toLowerCase()).toMatch(/nested/);
  });

  it('describes inputs, decisions and outputs in plain English', () => {
    const source = ['START', '  INPUT age', '  IF age >= 18 THEN', '    PRINT "adult"', '  ENDIF', 'STOP'].join('\n');
    const result = explainProgram(source, 'pseudocode');

    const inputStep = result.steps.find((step) => step.text.startsWith('reads'));
    const ifStep = result.steps.find((step) => step.text.startsWith('checks'));
    const printStep = result.steps.find((step) => step.text.includes('adult'));

    expect(inputStep?.text).toMatch(/reads/);
    expect(ifStep?.text).toContain('age >= 18');
    expect(printStep?.text).toMatch(/displays/);
    expect(result.concepts).toContain('selection');
  });

  it('works for Python input and output', () => {
    const source = ['name = input("Your name: ")', 'print("Hello,", name)'].join('\n');
    const result = explainProgram(source, 'python');

    expect(result.summary.toLowerCase()).toMatch(/read/);
    expect(result.summary.toLowerCase()).toMatch(/display/);
    expect(result.steps.map((step) => step.line)).toEqual([1, 2]);
    expect(result.steps[0].text).toMatch(/reads a value/);
    expect(result.concepts).toContain('input/output');
    expect(result.complexity.time).toBe('O(1)');
  });

  it('explains a C program with a loop', () => {
    const source = [
      '#include <stdio.h>',
      'int main(void) {',
      '    int i;',
      '    for (i = 0; i < 3; i++) {',
      '        printf("%d\\n", i);',
      '    }',
      '    return 0;',
      '}',
    ].join('\n');
    const result = explainProgram(source, 'c');

    expect(result.complexity.time).toBe('O(n)');
    expect(result.steps.some((step) => /displays/.test(step.text))).toBe(true);
    expect(result.steps.some((step) => /repeats/.test(step.text))).toBe(true);
  });

  it('handles an empty program without throwing', () => {
    const result = explainProgram('', 'python');

    expect(result.title.toLowerCase()).toContain('empty');
    expect(result.steps).toEqual([]);
    expect(result.summary.length).toBeGreaterThan(20);
    expect(result.complexity.time).toBe('O(1)');
    expect(result.concepts).toEqual([]);
  });

  it('only reports concepts from the fixed vocabulary', () => {
    const sources: Array<[string, 'pseudocode' | 'c' | 'python']> = [
      ['START\n  INPUT n\n  PRINT n\nSTOP', 'pseudocode'],
      ['START\n  FOR i = 1 TO 3\n    PRINT i\n  ENDFOR\nSTOP', 'pseudocode'],
      ['def square(x):\n    return x * x', 'python'],
      ['numbers = [1, 2]\nprint(numbers[0])', 'python'],
    ];
    for (const [source, language] of sources) {
      const result = explainProgram(source, language);
      for (const concept of result.concepts) {
        expect(CONCEPTS).toContain(concept);
      }
    }
  });

  it('is deterministic for the same input', () => {
    const source = 'START\nINPUT n\nFOR i = 1 TO n\n  PRINT i\nENDFOR\nSTOP';
    expect(explainProgram(source, 'pseudocode')).toEqual(explainProgram(source, 'pseudocode'));
  });
});
