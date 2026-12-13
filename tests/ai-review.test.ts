import { describe, expect, it } from 'vitest';

import { reviewProgram } from '@/lib/ai/engine';

const SEVERITY_RANK: Record<string, number> = { error: 0, warning: 1, info: 2 };

describe('reviewProgram', () => {
  it('catches a missing colon in Python', () => {
    const review = reviewProgram('count = 0\nif count > 0\n    print(count)', 'python');
    const finding = review.findings.find((entry) => entry.rule === 'python/missing-colon');
    expect(finding).toBeDefined();
    expect(finding?.line).toBe(2);
    expect(finding?.severity).toBe('error');
    expect(finding?.message.toLowerCase()).toContain('colon');
  });

  it('catches = used in a condition', () => {
    const python = reviewProgram('limit = 5\nif limit = 5:\n    print("same")', 'python');
    const pythonFinding = python.findings.find((entry) => entry.rule === 'logic/assignment-in-condition');
    expect(pythonFinding).toBeDefined();
    expect(pythonFinding?.line).toBe(2);
    expect(pythonFinding?.message).toContain("'=='");
    expect(pythonFinding?.severity).toBe('error');

    const c = reviewProgram(
      ['#include <stdio.h>', 'int main(void) {', '    int x = 0;', '    if (x = 1) {', '        printf("%d", x);', '    }', '    return 0;', '}'].join('\n'),
      'c',
    );
    expect(c.findings.some((entry) => entry.rule === 'logic/assignment-in-condition' && entry.line === 4)).toBe(true);
  });

  it('catches a missing ENDIF in pseudocode', () => {
    const review = reviewProgram('IF x > 0 THEN\n  PRINT x', 'pseudocode');
    const finding = review.findings.find((entry) => entry.rule === 'pseudo/unclosed-block');
    expect(finding).toBeDefined();
    expect(finding?.line).toBe(1);
    expect(finding?.severity).toBe('error');
    expect(finding?.message).toContain('ENDIF');
  });

  it('catches a missing semicolon in C', () => {
    const source = [
      '#include <stdio.h>',
      'int main(void) {',
      '    int x = 5',
      '    printf("%d", x);',
      '    return 0;',
      '}',
    ].join('\n');
    const review = reviewProgram(source, 'c');
    const finding = review.findings.find((entry) => entry.rule === 'c/missing-semicolon');
    expect(finding).toBeDefined();
    expect(finding?.line).toBe(3);
    expect(finding?.severity).toBe('error');
    expect(review.score).toBe(75);
  });

  it('catches pseudocode IF without THEN and FOR without TO', () => {
    const ifReview = reviewProgram('IF x > 0\n  PRINT x\nENDIF', 'pseudocode');
    expect(ifReview.findings.some((entry) => entry.rule === 'pseudo/if-missing-then')).toBe(true);

    const forReview = reviewProgram('FOR i = 1\n  PRINT i\nENDFOR', 'pseudocode');
    expect(forReview.findings.some((entry) => entry.rule === 'pseudo/for-missing-to')).toBe(true);
  });

  it('catches printf format and argument mismatches', () => {
    const source = ['#include <stdio.h>', 'int main(void) {', '    printf("%d %d", 1);', '    return 0;', '}'].join('\n');
    const review = reviewProgram(source, 'c');
    const finding = review.findings.find((entry) => entry.rule === 'c/printf-arguments');
    expect(finding).toBeDefined();
    expect(finding?.line).toBe(3);
    expect(finding?.severity).toBe('warning');
  });

  it('catches a forever-true loop with no break', () => {
    const review = reviewProgram('WHILE TRUE DO\n  PRINT "tick"\nENDWHILE', 'pseudocode');
    expect(review.findings.some((entry) => entry.rule === 'logic/infinite-loop' && entry.line === 1)).toBe(true);
  });

  it('reports a literal division by zero in C', () => {
    const source = ['#include <stdio.h>', 'int main(void) {', '    int x = 10 / 0;', '    printf("%d", x);', '    return 0;', '}'].join('\n');
    const review = reviewProgram(source, 'c');
    expect(review.findings.some((entry) => entry.rule === 'logic/division-by-zero' && entry.line === 3)).toBe(true);
  });

  it('reports info-level issues: unused variable and missing return 0', () => {
    const python = reviewProgram('spare = 5\nprint("done")', 'python');
    const unused = python.findings.find((entry) => entry.rule === 'style/unused-variable');
    expect(unused).toBeDefined();
    expect(unused?.severity).toBe('info');

    const c = reviewProgram(['#include <stdio.h>', 'int main(void) {', '    printf("hi");', '}'].join('\n'), 'c');
    expect(c.findings.some((entry) => entry.rule === 'c/missing-return-main')).toBe(true);
  });

  it('reports code after a return as unreachable', () => {
    const source = ['def f():', '    return 1', '    print("never")'].join('\n');
    const review = reviewProgram(source, 'python');
    expect(review.findings.some((entry) => entry.rule === 'logic/unreachable-code' && entry.line === 3)).toBe(true);
  });

  it('reports a variable used before it is assigned', () => {
    const review = reviewProgram('print(total)\ntotal = 1', 'python');
    const finding = review.findings.find((entry) => entry.rule === 'logic/undeclared-variable');
    expect(finding).toBeDefined();
    expect(finding?.line).toBe(1);
    expect(finding?.message).toContain('total');
  });

  it('gives a clean program full marks', () => {
    const source = [
      'value = int(input("Number: "))',
      'if value > 0:',
      '    print("positive")',
      'else:',
      '    print("not positive")',
    ].join('\n');
    const review = reviewProgram(source, 'python');
    expect(review.findings).toEqual([]);
    expect(review.score).toBe(100);
    expect(review.verdict.length).toBeGreaterThan(10);
  });

  it('keeps scores inside 0..100 and deducts for findings', () => {
    const clean = reviewProgram('x = 1\nprint(x)', 'python');
    const broken = reviewProgram('x = \ny = x +', 'python');
    for (const review of [clean, broken]) {
      expect(review.score).toBeGreaterThanOrEqual(0);
      expect(review.score).toBeLessThanOrEqual(100);
    }
    expect(broken.score).toBeLessThan(clean.score);
  });

  it('treats an empty program as score 0 with exactly one info finding', () => {
    for (const source of ['', '   \n\n']) {
      const review = reviewProgram(source, 'pseudocode');
      expect(review.score).toBe(0);
      expect(review.findings).toHaveLength(1);
      expect(review.findings[0].severity).toBe('info');
      expect(review.findings[0].rule).toBe('general/empty-program');
    }
  });

  it('sorts findings by line and then by severity', () => {
    const review = reviewProgram('if x = 5:\n    print(x)\nprint(y)', 'python');
    expect(review.findings.length).toBeGreaterThan(1);
    for (let index = 1; index < review.findings.length; index += 1) {
      const previous = review.findings[index - 1];
      const current = review.findings[index];
      const lineOrder = previous.line < current.line || (previous.line === current.line && SEVERITY_RANK[previous.severity] <= SEVERITY_RANK[current.severity]);
      expect(lineOrder).toBe(true);
    }
  });
});
