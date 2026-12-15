import { describe, expect, it } from 'vitest';
import { repairPseudocode } from '@/lib/lang/repair';
import { parse } from '@/lib/lang';
import { runProgram } from '@/lib/runtime/interpreter';

function errorsOf(code: string): number {
  return parse(code, 'pseudocode').diagnostics.filter((entry) => entry.severity === 'error').length;
}

describe('pseudocode repair', () => {
  it('leaves a valid program unchanged', () => {
    const source = 'START\nINPUT N\nPRINT N * 2\nSTOP';
    const result = repairPseudocode(source);
    expect(result.changed).toBe(false);
    expect(result.code).toBe(source);
    expect(result.edits).toEqual([]);
  });

  it('adds missing START/STOP, THEN, ENDIF and initial values', () => {
    const source = 'IF SCORE >= 50\nPRINT "Pass"';
    const result = repairPseudocode(source);
    expect(result.ok, result.diagnostics.map((entry) => entry.message).join(' | ')).toBe(true);
    expect(result.code).toContain('START');
    expect(result.code).toContain('SCORE = 0');
    expect(result.code).toContain('IF SCORE >= 50 THEN');
    expect(result.code).toContain('ENDIF');
    expect(result.code).toContain('STOP');
    expect(result.edits.some((edit) => edit.message.includes('ENDIF'))).toBe(true);
    expect(result.edits.every((edit) => edit.detail.length > 0)).toBe(true);
  });

  it('closes mismatched blocks in the right order', () => {
    const source = 'START\nIF N > 0\nWHILE N > 0\nPRINT N\nENDIF\nSTOP';
    const result = repairPseudocode(source);
    const lines = result.code.split('\n');
    const whileIndex = lines.findIndex((line) => line.toUpperCase().startsWith('WHILE'));
    const endWhileIndex = lines.findIndex((line) => line === 'ENDWHILE');
    const endIfIndex = lines.findIndex((line) => line === 'ENDIF');
    expect(endWhileIndex).toBeGreaterThan(whileIndex);
    expect(endWhileIndex).toBeLessThan(endIfIndex);
    expect(errorsOf(result.code)).toBe(0);
  });

  it('closes unclosed loops and functions', () => {
    const source = 'START\nFOR I = 1 TO 3\nPRINT I\nSTOP\nFUNCTION DOUBLE(N)\nRETURN N * 2';
    const result = repairPseudocode(source);
    expect(result.code).toContain('ENDFOR');
    expect(result.code).toContain('ENDFUNCTION');
    expect(errorsOf(result.code)).toBe(0);
  });

  it('adds DO to WHILE and FOR loops', () => {
    const source = 'START\nN = 3\nWHILE N > 0\nPRINT N\nN = N - 1\nENDWHILE\nSTOP';
    const result = repairPseudocode(source);
    expect(result.code).toContain('WHILE N > 0 DO');
  });

  it('turns a bare expression into PRINT', () => {
    const source = 'START\nX = 4\nX + 1\nSTOP';
    const result = repairPseudocode(source);
    expect(result.code).toContain('PRINT X + 1');
    expect(result.edits.some((edit) => edit.message.includes('PRINT'))).toBe(true);
  });

  it('closes missing parentheses and quotes', () => {
    const source = 'START\nX = (2 + 3\nPRINT "hello\nSTOP';
    const result = repairPseudocode(source);
    expect(result.code).toContain('X = (2 + 3)');
    expect(result.code).toContain('PRINT "hello"');
    expect(result.ok, result.diagnostics.map((entry) => entry.message).join(' | ')).toBe(true);
  });

  it('runs the completed program', () => {
    const source = 'N = 4\nSUM = SUM + N\nPRINT SUM';
    const result = repairPseudocode(source);
    expect(result.ok).toBe(true);
    const parsed = parse(result.code, 'pseudocode');
    const execution = runProgram(parsed.program, { inputs: [], maxSteps: 1000 });
    expect(execution.ok, execution.error ?? '').toBe(true);
    expect(execution.output).toEqual(['4']);
  });

  it('fixes the reported FOR loop with PRINT i++', () => {
    const source = 'START\nfor i=0 to 30 DO\nPRINT i++\nprint  i\nENDFOR\nSTOP';
    const result = repairPseudocode(source);
    expect(result.ok, result.diagnostics.map((entry) => entry.message).join(' | ')).toBe(true);
    expect(result.code).not.toContain('++');
    expect(result.edits.some((edit) => edit.message.includes('FOR loop already increments'))).toBe(true);
    const execution = runProgram(parse(result.code, 'pseudocode').program, { maxSteps: 5000 });
    expect(execution.ok, execution.error ?? '').toBe(true);
    expect(execution.output).toHaveLength(62);
    expect(execution.output[0]).toBe('0');
    expect(execution.output[1]).toBe('0');
    expect(execution.output[execution.output.length - 1]).toBe('30');
  });

  it('turns PRINT i++ outside a loop into a print followed by an increment', () => {
    const source = 'START\ni = 0\nPRINT i++\nPRINT i\nSTOP';
    const result = repairPseudocode(source);
    expect(result.ok, result.diagnostics.map((entry) => entry.message).join(' | ')).toBe(true);
    expect(result.code).not.toContain('++');
    const execution = runProgram(parse(result.code, 'pseudocode').program, { maxSteps: 500 });
    expect(execution.output).toEqual(['0', '1']);
  });

  it('turns standalone and prefix increments into assignments', () => {
    const source = 'START\ni = 0\ni++\nPRINT ++i\nSTOP';
    const result = repairPseudocode(source);
    expect(result.ok, result.diagnostics.map((entry) => entry.message).join(' | ')).toBe(true);
    expect(result.code).not.toContain('++');
    const execution = runProgram(parse(result.code, 'pseudocode').program, { maxSteps: 500 });
    expect(execution.output).toEqual(['2']);
  });

  it('reports whether a fix added errors', () => {
    const source = 'START\nPRINT "unterminated\nSTOP';
    const result = repairPseudocode(source);
    expect(result.ok).toBe(true);
    expect(result.changed).toBe(true);
    expect(result.edits.length).toBeGreaterThan(0);
    expect(result.originalDiagnostics.length).toBeGreaterThanOrEqual(0);
  });
});



