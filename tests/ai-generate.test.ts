import { describe, expect, it } from 'vitest';

import { generateProgram } from '@/lib/ai/engine';

interface BlockCounts {
  ifs: number;
  endifs: number;
  fors: number;
  endfors: number;
  whiles: number;
  endwhiles: number;
  functions: number;
  endfunctions: number;
}

function blockCounts(code: string): BlockCounts {
  const lines = code
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const count = (pattern: RegExp) => lines.filter((line) => pattern.test(line)).length;
  return {
    ifs: count(/^IF\b/i),
    endifs: count(/^ENDIF\b/i),
    fors: count(/^FOR\b/i),
    endfors: count(/^ENDFOR\b/i),
    whiles: count(/^WHILE\b/i),
    endwhiles: count(/^ENDWHILE\b/i),
    functions: count(/^FUNCTION\b/i),
    endfunctions: count(/^ENDFUNCTION\b/i),
  };
}

function expectWellFormedPseudocode(code: string): void {
  const lines = code
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  expect(lines[0]).toBe('START');
  expect(lines[lines.length - 1]).toBe('STOP');
  const counts = blockCounts(code);
  expect(counts.ifs).toBe(counts.endifs);
  expect(counts.fors).toBe(counts.endfors);
  expect(counts.whiles).toBe(counts.endwhiles);
  expect(counts.functions).toBe(counts.endfunctions);
}

describe('generateProgram', () => {
  it('generates a real factorial program with a loop and an input', () => {
    const generated = generateProgram('factorial of a number');

    expect(generated.language).toBe('pseudocode');
    expect(generated.code).toMatch(/\bFOR\b/);
    expect(generated.code).toMatch(/END\s*FOR|\bWHILE\b/);
    expect(generated.code).toMatch(/\bINPUT\b/);
    expect(generated.code).not.toMatch(/TODO/i);
    expect(generated.confidence).toBeGreaterThan(0.7);
    expect(generated.confidence).toBeLessThanOrEqual(0.98);
    expect(generated.title.toLowerCase()).toContain('factorial');
    expect(generated.assumptions.length).toBeGreaterThanOrEqual(1);
    expectWellFormedPseudocode(generated.code);
  });

  it('uses the number from a factorial prompt', () => {
    const generated = generateProgram('factorial of 5');
    expect(generated.code).toContain('n = 5');
    expect(generated.code).not.toMatch(/TODO/i);
    expectWellFormedPseudocode(generated.code);
  });

  it('generates an average program', () => {
    const generated = generateProgram('average of 5 numbers');

    expect(generated.language).toBe('pseudocode');
    expect(generated.code).toMatch(/\bINPUT\b/);
    expect(generated.code).toMatch(/\bFOR\b/);
    expect(generated.code).toMatch(/\bENDFOR\b/);
    expect(generated.code).toMatch(/total/i);
    expect(generated.code).toMatch(/average/i);
    expect(generated.code).not.toMatch(/TODO/i);
    expect(generated.explanation.split('.').filter((part) => part.trim().length > 0).length).toBeGreaterThanOrEqual(2);
    expectWellFormedPseudocode(generated.code);
  });

  it('generates an even/odd program with a conditional', () => {
    const generated = generateProgram('check whether a number is even or odd');

    expect(generated.code).toMatch(/\bIF\b/);
    expect(generated.code).toMatch(/\bTHEN\b/);
    expect(generated.code).toMatch(/\bELSE\b/);
    expect(generated.code).toMatch(/\bENDIF\b/);
    expect(generated.code).toMatch(/%\s*2/);
    expect(generated.code).not.toMatch(/TODO/i);
    expectWellFormedPseudocode(generated.code);
  });

  it('uses the parsed number in a times table', () => {
    const generated = generateProgram('print the table of 7');

    expect(generated.code).toContain('7');
    expect(generated.code).toMatch(/FOR\s+i\s*=\s*1\s+TO\s+\d+/i);
    expect(generated.code).toMatch(/\bENDFOR\b/);
    expect(generated.code).toMatch(/n \* i/);
    expect(generated.code).not.toMatch(/TODO/i);
    expectWellFormedPseudocode(generated.code);
  });

  it('falls back to a starter with assumptions for an unknown prompt', () => {
    const generated = generateProgram('write something about butterflies');

    expect(generated.code.trim().length).toBeGreaterThan(0);
    expect(generated.code).toMatch(/START/);
    expect(generated.code).toMatch(/STOP/);
    expect(generated.code).toMatch(/TODO/);
    expect(generated.assumptions.length).toBeGreaterThanOrEqual(1);
    expect(generated.confidence).toBeLessThanOrEqual(0.6);
    expect(generated.language).toBe('pseudocode');
  });

  it('never returns empty code, even with an empty prompt', () => {
    const generated = generateProgram('');
    expect(generated.code.trim().length).toBeGreaterThan(0);
    expect(generated.confidence).toBeLessThanOrEqual(0.6);
    expect(generated.assumptions.length).toBeGreaterThanOrEqual(1);
  });

  it('covers the classroom intents with structured pseudocode', () => {
    const prompts = [
      'factorial of a number',
      'fibonacci sequence',
      'first 20 terms of fibonacci',
      'prime number check',
      'average of numbers',
      'even or odd',
      'largest of three numbers',
      'smallest of two numbers',
      'countdown from 10',
      'print the table of 7',
      'multiplication square 5 by 5',
      'sum of two numbers',
      'sum of the first 10 numbers',
      'reverse a string',
      'grade calculator',
      'temperature conversion',
      'swap two variables',
      'password check',
      'ATM menu',
      'multiplication table of 4',
      'FizzBuzz 1 to 20',
      'Hello World',
    ];

    for (const prompt of prompts) {
      const generated = generateProgram(prompt);
      expect(generated.code.trim().length, prompt).toBeGreaterThan(0);
      expect(generated.confidence, prompt).toBeGreaterThanOrEqual(0.5);
      expect(generated.code, prompt).not.toMatch(/TODO/i);
      expect(generated.title.trim().length, prompt).toBeGreaterThan(0);
      expect(Array.isArray(generated.assumptions), prompt).toBe(true);
      expectWellFormedPseudocode(generated.code);
    }
  });
});
