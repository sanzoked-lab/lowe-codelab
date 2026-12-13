import { describe, expect, it } from 'vitest';
import { detectLanguage, parse, SAMPLE_PROGRAMS } from '@/lib/lang';
import type { Diagnostic, Statement } from '@/lib/lang';

function errors(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
}

function parseBody(source: string): { statements: Statement[]; diagnostics: Diagnostic[] } {
  const result = parse(source, 'python');
  return { statements: result.program.body, diagnostics: result.diagnostics };
}

describe('python parser', () => {
  it('parses the sample program without errors', () => {
    const result = parse(SAMPLE_PROGRAMS.python, 'python');
    expect(errors(result.diagnostics)).toEqual([]);
    expect(result.program.language).toBe('python');
    expect(result.program.body.map((statement) => statement.kind)).toEqual(['input', 'input', 'assign', 'output']);
  });

  it('parses indentation based if / elif / else', () => {
    const { statements, diagnostics } = parseBody(`
x = int(input())
if x > 0:
    print("positive")
elif x < 0:
    print("negative")
else:
    print("zero")
`);
    expect(errors(diagnostics)).toEqual([]);
    const statement = statements[1];
    expect(statement.kind).toBe('if');
    if (statement.kind !== 'if') return;
    expect(statement.branches).toHaveLength(2);
    expect(statement.elseBody).not.toBeNull();
    expect(statement.branches[0].body[0]).toMatchObject({ kind: 'output' });
  });

  it('parses nested indentation inside while', () => {
    const { statements, diagnostics } = parseBody(`
i = 0
while i < 5:
    if i % 2 == 0:
        print(i)
    i += 1
`);
    expect(errors(diagnostics)).toEqual([]);
    const loop = statements[1];
    expect(loop.kind).toBe('while');
    if (loop.kind !== 'while') return;
    expect(loop.body[0]).toMatchObject({ kind: 'if' });
    expect(loop.body[1]).toMatchObject({ kind: 'assign', op: '+=' });
  });

  it('parses for i in range with exclusive end and step', () => {
    const { statements, diagnostics } = parseBody(`
for i in range(0, 10, 2):
    print(i)
for j in range(5):
    print(j)
for k in range(10, 0, -1):
    print(k)
`);
    expect(errors(diagnostics)).toEqual([]);
    expect(statements[0]).toMatchObject({
      kind: 'forRange',
      variable: 'i',
      inclusive: false,
      start: { kind: 'number', value: 0 },
      end: { kind: 'number', value: 10 },
      step: { kind: 'number', value: 2 },
    });
    expect(statements[1]).toMatchObject({ kind: 'forRange', variable: 'j', start: { kind: 'number', value: 0 }, end: { kind: 'number', value: 5 } });
    expect(statements[2]).toMatchObject({ kind: 'forRange', variable: 'k', step: { kind: 'unary', op: '-' } });
  });

  it('parses def / return and calls', () => {
    const result = parse(`
def add(a, b):
    return a + b

total = add(4, 7)
print(total)
`, 'python');
    expect(errors(result.diagnostics)).toEqual([]);
    expect(result.program.functions).toHaveLength(1);
    const fn = result.program.functions[0];
    expect(fn.name).toBe('add');
    expect(fn.params.map((param) => param.name)).toEqual(['a', 'b']);
    expect(fn.returns).toBe('number');
    expect(fn.body[0]).toMatchObject({ kind: 'return' });
    expect(result.program.body.at(-1)).toMatchObject({ kind: 'output' });
  });

  it('distinguishes int(input()) from bare input()', () => {
    const { statements, diagnostics } = parseBody(`
number = int(input("number? "))
text = input("text? ")
real = float(input())
`);
    expect(errors(diagnostics)).toEqual([]);
    expect(statements[0]).toMatchObject({ kind: 'input', name: 'number', inputType: 'number', prompt: 'number? ' });
    expect(statements[1]).toMatchObject({ kind: 'input', name: 'text', inputType: 'string', prompt: 'text? ' });
    expect(statements[2]).toMatchObject({ kind: 'input', name: 'real', inputType: 'number' });
  });

  it('accepts the canonical a = int(input()) form without diagnostics', () => {
    const result = parse('a = int(input())\nb = int(input())\nprint(a + b)\n', 'python');
    expect(errors(result.diagnostics)).toEqual([]);
    expect(result.program.body.map((statement) => statement.kind)).toEqual(['input', 'input', 'output']);
    expect(result.program.body[0]).toMatchObject({ kind: 'input', name: 'a', inputType: 'number' });
    expect(result.program.body[1]).toMatchObject({ kind: 'input', name: 'b', inputType: 'number' });
  });

  it('parses lists, indexing, augmented assignments and print with multiple values', () => {
    const { statements, diagnostics } = parseBody(`
nums = [1, 2, 3]
nums[0] += 10
print("first", nums[0])
print(1, 2, sep="")
`);
    expect(errors(diagnostics)).toEqual([]);
    expect(statements[0]).toMatchObject({ kind: 'assign', value: { kind: 'array' } });
    expect(statements[1]).toMatchObject({ kind: 'assign', target: { kind: 'index', name: 'nums' }, op: '+=' });
    expect(statements[2]).toMatchObject({ kind: 'output' });
    if (statements[2].kind !== 'output') return;
    expect(statements[2].values).toHaveLength(2);
    expect(statements[3]).toMatchObject({ kind: 'output' });
    if (statements[3].kind !== 'output') return;
    expect(statements[3].values).toHaveLength(1);
  });

  it('converts a simple f-string into concatenation', () => {
    const { statements, diagnostics } = parseBody(`
name = "Ada"
print(f"Hello {name}!")
`);
    expect(errors(diagnostics)).toEqual([]);
    const output = statements[1];
    expect(output.kind).toBe('output');
    if (output.kind !== 'output') return;
    expect(output.values[0]).toMatchObject({ kind: 'binary', op: '+' });
  });

  it('handles boolean operators and comparison chains', () => {
    const { statements, diagnostics } = parseBody(`
x = int(input())
if x > 0 and x < 10 or not False:
    print(True)
`);
    expect(errors(diagnostics)).toEqual([]);
    const statement = statements[1];
    expect(statement.kind).toBe('if');
    if (statement.kind !== 'if') return;
    expect(statement.branches[0].condition).toMatchObject({ kind: 'binary', op: '||' });
  });

  it('ignores comments and blank lines', () => {
    const { statements, diagnostics } = parseBody(`
# a comment
x = 1  # trailing

print(x)
`);
    expect(errors(diagnostics)).toEqual([]);
    expect(statements.map((statement) => statement.kind)).toEqual(['assign', 'output']);
  });

  it('diagnoses unsupported imports, classes and comprehensions', () => {
    const cases = [
      'import os\nprint(1)\n',
      'from math import sqrt\n',
      'class Foo:\n    pass\n',
      'nums = [x for x in range(3)]\nprint(nums)\n',
      'values = {1: 2}\n',
    ];
    for (const source of cases) {
      const result = parse(source, 'python');
      expect(result.program).toBeDefined();
      expect(errors(result.diagnostics).length).toBeGreaterThan(0);
    }
  });

  it('recovers from malformed indentation and syntax without throwing', () => {
    const cases = [
      'if x:\nprint(1)\n',
      'def broken(:\n    return 1\n',
      'x = (1 + 2\nprint(x)\n',
      '',
      'x = = 2\n',
    ];
    for (const source of cases) {
      const result = parse(source, 'python');
      expect(result.program).toBeDefined();
      expect(Array.isArray(result.diagnostics)).toBe(true);
      if (source.trim().length > 0) expect(result.diagnostics.length).toBeGreaterThan(0);
    }
  });

  it('is detected as python', () => {
    expect(detectLanguage(SAMPLE_PROGRAMS.python)).toBe('python');
  });
});
