import { describe, expect, it } from 'vitest';
import { SEED_DATA } from '@/lib/data/seed';
import { parse } from '@/lib/lang';
import { gradeProgram } from '@/lib/runtime/grade';
import type { Lesson, LessonBlock } from '@/lib/data/types';

function challenge(id: string): Extract<LessonBlock, { type: 'challenge' }> {
  for (const lesson of SEED_DATA.lessons as Lesson[]) {
    for (const block of lesson.blocks) {
      if (block.id === id && block.type === 'challenge') return block;
    }
  }
  throw new Error(`Challenge ${id} not found`);
}

function grade(code: string, id: string) {
  const block = challenge(id);
  const parsed = parse(code, block.language);
  expect(parsed.diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
  return { result: gradeProgram(parsed.program, block.tests), block };
}

describe('seed challenges are actually solvable', () => {
  it('grades the add-three-numbers challenge', () => {
    const { result } = grade('START\nINPUT A\nINPUT B\nINPUT C\nTOTAL = A + B + C\nPRINT TOTAL\nSTOP', 'l1-b8');
    expect(result.passed, JSON.stringify(result.outcomes)).toBe(true);
  });

  it('grades the largest-of-three challenge', () => {
    const code = [
      'START',
      'INPUT A',
      'INPUT B',
      'INPUT C',
      'IF A >= B AND A >= C THEN',
      '  PRINT A',
      'ELSE IF B >= A AND B >= C THEN',
      '  PRINT B',
      'ELSE',
      '  PRINT C',
      'ENDIF',
      'STOP',
    ].join('\n');
    const { result } = grade(code, 'l2-b7');
    expect(result.passed, JSON.stringify(result.outcomes)).toBe(true);
  });

  it('grades the factorial challenge', () => {
    const code = 'START\nINPUT N\nRESULT = 1\nFOR i = 1 TO N\n  RESULT = RESULT * i\nENDFOR\nPRINT RESULT\nSTOP';
    const { result } = grade(code, 'l3-b7');
    expect(result.passed, JSON.stringify(result.outcomes)).toBe(true);
  });

  it('grades the function challenge', () => {
    const code = [
      'START',
      'INPUT N',
      'PRINT DOUBLE(N)',
      'STOP',
      'FUNCTION DOUBLE(N)',
      '  RETURN N * 2',
      'ENDFUNCTION',
    ].join('\n');
    const { result } = grade(code, 'l4-b6');
    expect(result.passed, JSON.stringify(result.outcomes)).toBe(true);
  });

  it('grades the array maximum challenge', () => {
    const code = [
      'START',
      'NUMBERS = [12, 45, 7, 33, 28]',
      'LARGEST = NUMBERS[0]',
      'FOR i = 1 TO 4',
      '  IF NUMBERS[i] > LARGEST THEN',
      '    LARGEST = NUMBERS[i]',
      '  ENDIF',
      'ENDFOR',
      'PRINT LARGEST',
      'STOP',
    ].join('\n');
    const { result } = grade(code, 'l5-b7');
    expect(result.passed, JSON.stringify(result.outcomes)).toBe(true);
  });

  it('grades the published sum assignment', () => {
    const assignment = SEED_DATA.assignments.find((entry) => entry.id === 'assignment-1');
    expect(assignment).toBeDefined();
    if (!assignment) return;
    const parsed = parse('START\nINPUT A\nINPUT B\nSUM = A + B\nPRINT SUM\nSTOP', assignment.language);
    const result = gradeProgram(parsed.program, assignment.tests);
    expect(result.passed, JSON.stringify(result.outcomes)).toBe(true);
  });

  it('grades a C assignment submission', () => {
    const solution = '#include <stdio.h>\nint main(void) {\n    double a, b;\n    scanf("%lf", &a);\n    scanf("%lf", &b);\n    printf("%g\\n", a + b);\n    return 0;\n}';
    const parsed = parse(solution, 'c');
    expect(parsed.diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
    const result = gradeProgram(parsed.program, [
      { id: 'c1', name: '4 + 7', inputs: ['4', '7'], expectedOutput: ['11'] },
      { id: 'c2', name: 'decimals', inputs: ['2.5', '1.5'], expectedOutput: ['4'] },
    ]);
    expect(result.passed, JSON.stringify(result.outcomes)).toBe(true);
  });

  it('grades a C++ assignment submission', () => {
    const solution = '#include <iostream>\nusing namespace std;\nint main() {\n    double a, b;\n    cin >> a >> b;\n    cout << a + b << endl;\n    return 0;\n}';
    const parsed = parse(solution, 'cpp');
    expect(parsed.diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
    const result = gradeProgram(parsed.program, [
      { id: 'cpp1', name: '4 + 7', inputs: ['4', '7'], expectedOutput: ['11'] },
      { id: 'cpp2', name: 'negative', inputs: ['-3', '10'], expectedOutput: ['7'] },
    ]);
    expect(result.passed, JSON.stringify(result.outcomes)).toBe(true);
  });

  it('grades the published factorial assignment in Python', () => {
    const assignment = SEED_DATA.assignments.find((entry) => entry.id === 'assignment-3');
    expect(assignment).toBeDefined();
    if (!assignment) return;
    const parsed = parse('n = int(input())\nresult = 1\nfor i in range(1, n + 1):\n    result = result * i\nprint(result)', assignment.language);
    const result = gradeProgram(parsed.program, assignment.tests);
    expect(result.passed, JSON.stringify(result.outcomes)).toBe(true);
  });
});

