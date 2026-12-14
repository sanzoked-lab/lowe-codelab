import { describe, expect, it } from 'vitest';
import { DEFAULT_FORMULA, buildFormula } from '@/lib/formula/generate';
import { convert, parse } from '@/lib/lang';
import { runProgram } from '@/lib/runtime/interpreter';

describe('formula studio engine', () => {
  it('builds and executes the default sum formula', () => {
    const result = buildFormula(DEFAULT_FORMULA);
    expect(result.ok, result.errors.join(' | ')).toBe(true);
    expect(result.code).toContain('FOR k = 1 TO 5');
    expect(result.code).toContain('total = total + i');
    expect(result.code).toContain('i = i + 1');
    expect(result.execution.output).toEqual(['15']);
    expect(result.loop.iterations).toBe(5);
    expect(result.variables).toEqual(
      expect.arrayContaining([
        { name: 'total', value: '15' },
        { name: 'i', value: '6' },
      ]),
    );
  });

  it('builds a while loop with a changing condition', () => {
    const result = buildFormula({
      formula: 'product = product * n',
      increment: 'n = n - 1',
      initial: 'product = 1\nn = 4',
      loopMode: 'while',
      repeat: 5,
      condition: 'n >= 1',
      output: 'product',
    });
    expect(result.ok, result.errors.join(' | ')).toBe(true);
    expect(result.code).toContain('WHILE n >= 1 DO');
    expect(result.execution.output).toEqual(['24']);
    expect(result.loop.iterations).toBe(4);
  });

  it('normalises ++ and -- increments', () => {
    const result = buildFormula({
      formula: 'count = count + 2',
      increment: 'count++',
      initial: 'count = 0',
      loopMode: 'repeat',
      repeat: 3,
      condition: '',
      output: 'count',
    });
    expect(result.ok, result.errors.join(' | ')).toBe(true);
    expect(result.code).toContain('count += 1');
    expect(result.execution.output).toEqual(['9']);
  });

  it('supports compound assignment in the formula', () => {
    const result = buildFormula({
      formula: 'total += i',
      increment: 'i++',
      initial: 'total = 0\ni = 1',
      loopMode: 'repeat',
      repeat: 3,
      condition: '',
      output: 'total',
    });
    expect(result.ok, result.errors.join(' | ')).toBe(true);
    expect(result.code).toContain('total += i');
    expect(result.execution.output).toEqual(['6']);
  });

  it('supports a formatted string output', () => {
    const result = buildFormula({
      formula: 'count = count + 2',
      increment: 'count = count + 1',
      initial: 'count = 0',
      loopMode: 'repeat',
      repeat: 3,
      condition: '',
      output: '"Count: " + count',
    });
    expect(result.ok, result.errors.join(' | ')).toBe(true);
    expect(result.execution.output).toEqual(['Count: 9']);
  });

  it('chooses a loop variable that does not collide with the teacher variables', () => {
    const result = buildFormula({
      formula: 'total = total + k',
      increment: 'k = k + 1',
      initial: 'total = 0\nk = 1',
      loopMode: 'repeat',
      repeat: 3,
      condition: '',
      output: 'total',
    });
    expect(result.ok, result.errors.join(' | ')).toBe(true);
    expect(result.code).not.toContain('FOR k =');
    expect(result.execution.output).toEqual(['6']);
  });

  it('reports invalid formula input instead of generating broken code', () => {
    const result = buildFormula({
      ...DEFAULT_FORMULA,
      formula: 'total total + i',
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('formula');
  });

  it('reports a runtime failure when starting values are missing', () => {
    const result = buildFormula({
      ...DEFAULT_FORMULA,
      initial: 'total = 0',
    });
    expect(result.ok).toBe(false);
    expect(result.execution.error).toBeTruthy();
    expect(result.code.length).toBeGreaterThan(0);
  });

  it('warns when a while loop cannot advance its condition', () => {
    const result = buildFormula({
      formula: 'total = total + 1',
      increment: 'total = total + 1',
      initial: 'total = 0\ni = 0',
      loopMode: 'while',
      repeat: 5,
      condition: 'i < 3',
      output: 'total',
    });
    expect(result.ok).toBe(false);
    expect(result.warnings.join(' ')).toContain('may never stop');
  });

  it('generated formula programs convert and execute in every target', () => {
    const result = buildFormula(DEFAULT_FORMULA);
    expect(result.ok).toBe(true);
    for (const target of ['pseudocode', 'python', 'c', 'cpp'] as const) {
      const conversion = convert(result.code, 'pseudocode', target);
      expect(conversion.diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
      const parsed = parse(conversion.code, target);
      expect(parsed.diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
      const execution = runProgram(parsed.program, { maxSteps: 1000 });
      expect(execution.ok, `${target}: ${execution.error ?? ''}\n${conversion.code}`).toBe(true);
      expect(execution.output).toEqual(['15']);
    }
  });
});


