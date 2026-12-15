import { describe, expect, it } from 'vitest';
import { parse } from '@/lib/lang';
import { programNeedsInput } from '@/lib/runtime/needs-input';

function needs(code: string, language: 'pseudocode' | 'python' | 'c' | 'cpp'): boolean {
  return programNeedsInput(parse(code, language).program);
}

describe('program input requirement', () => {
  it('shows input for pseudocode INPUT', () => {
    expect(needs('START\nINPUT A\nPRINT A\nSTOP', 'pseudocode')).toBe(true);
    expect(needs('START\nPRINT 1\nSTOP', 'pseudocode')).toBe(false);
  });

  it('shows input for Python input()', () => {
    expect(needs('a = int(input())\nprint(a)', 'python')).toBe(true);
    expect(needs('a = 4\nprint(a)', 'python')).toBe(false);
  });

  it('shows input for C scanf and C++ cin', () => {
    expect(needs('#include <stdio.h>\nint main(void) {\n  int a = 0;\n  scanf("%d", &a);\n  printf("%d", a);\n  return 0;\n}', 'c')).toBe(true);
    expect(needs('#include <iostream>\nint main() {\n  int a = 0;\n  std::cin >> a;\n  std::cout << a;\n  return 0;\n}', 'cpp')).toBe(true);
  });

  it('hides input for programs that only print', () => {
    expect(needs('#include <stdio.h>\nint main(void) {\n  printf("hi");\n  return 0;\n}', 'c')).toBe(false);
    expect(needs('#include <iostream>\nint main() {\n  std::cout << "hi";\n  return 0;\n}', 'cpp')).toBe(false);
  });

  it('detects input inside functions, branches and loops', () => {
    expect(needs('START\nFUNCTION READ()\nINPUT X\nRETURN X\nENDFUNCTION\nSTOP', 'pseudocode')).toBe(true);
    expect(needs('START\nWHILE A > 0 DO\nINPUT A\nENDWHILE\nSTOP', 'pseudocode')).toBe(true);
    expect(needs('START\nIF A > 0 THEN\nINPUT B\nENDIF\nSTOP', 'pseudocode')).toBe(true);
  });
});
