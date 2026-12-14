import { describe, expect, it } from 'vitest';
import { repairProgram } from '@/lib/lang/repair';
import { parse } from '@/lib/lang';
import { runProgram } from '@/lib/runtime/interpreter';

function errorCount(code: string, language: 'python' | 'c' | 'cpp'): number {
  return parse(code, language).diagnostics.filter((entry) => entry.severity === 'error').length;
}

describe('multi-language repair', () => {
  it('indents flat Python blocks and runs them', () => {
    const source = 'x = 4\nif x > 0:\nprint("yes")';
    const result = repairProgram(source, 'python');
    expect(result.ok, result.diagnostics.map((entry) => entry.message).join(' | ')).toBe(true);
    expect(result.code).toContain('    print("yes")');
    const execution = runProgram(parse(result.code, 'python').program, { inputs: [], maxSteps: 500 });
    expect(execution.output).toEqual(['yes']);
  });

  it('aligns Python else blocks and adds missing colons', () => {
    const source = 'x = 4\nif x > 0\nprint("yes")\nelse:\nprint("no")';
    const result = repairProgram(source, 'python');
    expect(result.ok, result.diagnostics.map((entry) => entry.message).join(' | ')).toBe(true);
    expect(result.code).toContain('if x > 0:');
    const lines = result.code.split('\n');
    expect(lines.find((line) => line.includes('else:'))?.startsWith('else:')).toBe(true);
    const execution = runProgram(parse(result.code, 'python').program, { inputs: [], maxSteps: 500 });
    expect(execution.output).toEqual(['yes']);
  });

  it('adds pass to an empty Python block', () => {
    const result = repairProgram('x = 1\nif x > 0:', 'python');
    expect(result.ok, result.diagnostics.map((entry) => entry.message).join(' | ')).toBe(true);
    expect(result.code).toContain('pass');
    expect(errorCount(result.code, 'python')).toBe(0);
  });

  it('prints a bare Python expression and initializes a missing value', () => {
    const source = 'total = total + 1\ntotal';
    const result = repairProgram(source, 'python');
    expect(result.ok, result.diagnostics.map((entry) => entry.message).join(' | ')).toBe(true);
    expect(result.code).toContain('total = 0');
    expect(result.code).toContain('print(total)');
    const execution = runProgram(parse(result.code, 'python').program, { inputs: [], maxSteps: 500 });
    expect(execution.output).toEqual(['1']);
  });

  it('wraps bare C statements in main with headers', () => {
    const source = 'printf("hi");';
    const result = repairProgram(source, 'c');
    expect(result.ok, result.diagnostics.map((entry) => entry.message).join(' | ')).toBe(true);
    expect(result.code).toContain('#include <stdio.h>');
    expect(result.code).toContain('int main(void) {');
    expect(result.code).toContain('return 0;');
    const execution = runProgram(parse(result.code, 'c').program, { inputs: [], maxSteps: 500 });
    expect(execution.output).toEqual(['hi']);
  });

  it('adds missing C semicolons and closing braces', () => {
    const source = '#include <stdio.h>\nint main(void) {\nprintf("hi")\nreturn 0\n';
    const result = repairProgram(source, 'c');
    expect(result.ok, result.diagnostics.map((entry) => entry.message).join(' | ')).toBe(true);
    expect(result.code).toContain('printf("hi");');
    expect(result.code).toContain('return 0;');
    expect(errorCount(result.code, 'c')).toBe(0);
  });

  it('adds std:: and headers for a C++ snippet', () => {
    const source = 'cout << "hi";';
    const result = repairProgram(source, 'cpp');
    expect(result.ok, result.diagnostics.map((entry) => entry.message).join(' | ')).toBe(true);
    expect(result.code).toContain('#include <iostream>');
    expect(result.code).toContain('std::cout');
    expect(result.code).toContain('int main() {');
  });

  it('leaves valid Python, C and C++ alone', () => {
    const python = 'x = 1\nprint(x)';
    expect(repairProgram(python, 'python').changed).toBe(false);
    const c = '#include <stdio.h>\nint main(void) {\n  printf("hi");\n  return 0;\n}\n';
    expect(repairProgram(c, 'c').changed).toBe(false);
    const cpp = '#include <iostream>\nint main() {\n  std::cout << "hi";\n  return 0;\n}\n';
    expect(repairProgram(cpp, 'cpp').changed).toBe(false);
  });
});
