import { describe, expect, it } from 'vitest';
import { detectLanguage, parse, SAMPLE_PROGRAMS } from '@/lib/lang';
import type { Diagnostic, Statement } from '@/lib/lang';

function errors(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
}

function parseBody(source: string, language: 'c' | 'cpp'): { statements: Statement[]; diagnostics: Diagnostic[] } {
  const result = parse(source, language);
  return { statements: result.program.body, diagnostics: result.diagnostics };
}

describe('C parser', () => {
  it('parses the C sample without errors', () => {
    const result = parse(SAMPLE_PROGRAMS.c, 'c');
    expect(errors(result.diagnostics)).toEqual([]);
    expect(result.program.language).toBe('c');
    const kinds = result.program.body.map((statement) => statement.kind);
    expect(kinds).toEqual(['declare', 'declare', 'declare', 'input', 'input', 'assign', 'output', 'return']);
    expect(result.program.functions).toEqual([]);
  });

  it('parses printf and scanf formats', () => {
    const { statements, diagnostics } = parseBody(
      `
#include <stdio.h>
int main(void) {
    int a;
    double value;
    char name[256];
    scanf("%d", &a);
    scanf("%lf", &value);
    scanf("%s", name);
    printf("a=%d value=%g name=%s\\n", a, value, name);
    return 0;
}
`,
      'c',
    );
    expect(errors(diagnostics)).toEqual([]);
    const inputs = statements.filter((statement) => statement.kind === 'input');
    expect(inputs).toHaveLength(3);
    expect(inputs[0]).toMatchObject({ name: 'a', inputType: 'number' });
    expect(inputs[2]).toMatchObject({ name: 'name', inputType: 'string' });
    const output = statements.find((statement) => statement.kind === 'output');
    expect(output).toMatchObject({ kind: 'output' });
    if (output?.kind !== 'output') return;
    expect(output.values).toHaveLength(1);
  });

  it('parses declarations, arrays and initialisers', () => {
    const { statements, diagnostics } = parseBody(
      `
int a = 1, b = 2;
double d = 2.5;
bool ok = true;
char letter = 'x';
char name[256] = "Ada";
int nums[] = {1, 2, 3};
int fixed[3];
`,
      'c',
    );
    expect(errors(diagnostics)).toEqual([]);
    expect(statements[0]).toMatchObject({ kind: 'declare', name: 'a', varType: 'number', init: { kind: 'number', value: 1 } });
    expect(statements[1]).toMatchObject({ kind: 'declare', name: 'b', varType: 'number' });
    expect(statements[5]).toMatchObject({ kind: 'declare', name: 'name', varType: 'string' });
    expect(statements[6]).toMatchObject({ kind: 'declare', name: 'nums', varType: 'array', init: { kind: 'array' } });
    expect(statements[7]).toMatchObject({ kind: 'declare', name: 'fixed', varType: 'array' });
  });

  it('parses if / else if / else, while and for loops', () => {
    const { statements, diagnostics } = parseBody(
      `
int main(void) {
    int i;
    if (i > 0) {
        i = i - 1;
    } else if (i == 0) {
        i = 10;
    } else {
        i = 0;
    }
    while (i < 5) {
        i++;
    }
    for (int j = 0; j < 5; j++) {
        i += j;
    }
    return 0;
}
`,
      'c',
    );
    expect(errors(diagnostics)).toEqual([]);
    expect(statements[0]).toMatchObject({ kind: 'declare', name: 'i' });
    expect(statements[1]).toMatchObject({ kind: 'if' });
    if (statements[1].kind !== 'if') return;
    expect(statements[1].branches).toHaveLength(2);
    expect(statements[1].elseBody).not.toBeNull();
    expect(statements[2]).toMatchObject({ kind: 'while' });
    const forStatement = statements[3];
    expect(forStatement).toMatchObject({ kind: 'forC' });
    if (forStatement.kind !== 'forC') return;
    expect(forStatement.init).toMatchObject({ kind: 'declare', name: 'j', varType: 'number' });
    expect(forStatement.update).toMatchObject({ kind: 'assign', target: { kind: 'variable', name: 'j' }, op: '+=' });
  });

  it('parses functions with typed parameters and return values', () => {
    const result = parse(
      `
int add(int a, int b) {
    return a + b;
}

int main(void) {
    int total = add(2, 3);
    printf("%d\\n", total);
    return 0;
}
`,
      'c',
    );
    expect(errors(result.diagnostics)).toEqual([]);
    expect(result.program.functions).toHaveLength(1);
    const fn = result.program.functions[0];
    expect(fn.name).toBe('add');
    expect(fn.params).toEqual([
      { name: 'a', type: 'number' },
      { name: 'b', type: 'number' },
    ]);
    expect(fn.returns).toBe('number');
    expect(fn.body[0]).toMatchObject({ kind: 'return' });
  });

  it('parses comments and multi-line block comments', () => {
    const { statements, diagnostics } = parseBody(
      `
// line comment
/* block
   comment */
int x = 1; // trailing
`,
      'c',
    );
    expect(errors(diagnostics)).toEqual([]);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatchObject({ kind: 'declare', name: 'x' });
  });

  it('diagnoses unsupported constructs instead of throwing', () => {
    const cases = [
      'struct Point { int x; int y; };\nint main(void) { return 0; }\n',
      'int main(void) { switch (1) { case 1: break; } return 0; }\n',
      'template <typename T> T id(T value) { return value; }\n',
      'int main(void) { goto end; end: return 0; }\n',
      '',
      'int main(void) { int x = ; return 0; }\n',
    ];
    for (const source of cases) {
      const result = parse(source, 'c');
      expect(result.program).toBeDefined();
      expect(Array.isArray(result.diagnostics)).toBe(true);
      if (source.trim().length > 0) expect(result.diagnostics.length).toBeGreaterThan(0);
    }
  });

  it('is detected as C', () => {
    expect(detectLanguage(SAMPLE_PROGRAMS.c)).toBe('c');
  });
});

describe('C++ parser', () => {
  it('parses the C++ sample without errors', () => {
    const result = parse(SAMPLE_PROGRAMS.cpp, 'cpp');
    expect(errors(result.diagnostics)).toEqual([]);
    expect(result.program.language).toBe('cpp');
    const kinds = result.program.body.map((statement) => statement.kind);
    expect(kinds).toEqual(['declare', 'declare', 'declare', 'input', 'input', 'assign', 'output', 'return']);
  });

  it('parses cout / cin / endl and std::string', () => {
    const { statements, diagnostics } = parseBody(
      `
#include <iostream>
#include <string>
using namespace std;

int main() {
    string name;
    double value = 0.0;
    cin >> name >> value;
    cout << "name=" << name << " value=" << value << endl;
    return 0;
}
`,
      'cpp',
    );
    expect(errors(diagnostics)).toEqual([]);
    const inputs = statements.filter((statement) => statement.kind === 'input');
    expect(inputs).toHaveLength(2);
    expect(inputs[0]).toMatchObject({ name: 'name', inputType: 'string' });
    expect(inputs[1]).toMatchObject({ name: 'value', inputType: 'number' });
    const output = statements.find((statement) => statement.kind === 'output');
    expect(output).toMatchObject({ kind: 'output' });
    if (output?.kind !== 'output') return;
    expect(output.values).toHaveLength(1);
  });

  it('parses recursive C++ functions', () => {
    const result = parse(
      `
int fact(int n) {
    if (n <= 1) return 1;
    return n * fact(n - 1);
}
int main() {
    cout << fact(5) << endl;
    return 0;
}
`,
      'cpp',
    );
    expect(errors(result.diagnostics)).toEqual([]);
    expect(result.program.functions[0]).toMatchObject({ kind: 'function', name: 'fact', returns: 'number' });
  });

  it('is detected as C++', () => {
    expect(detectLanguage(SAMPLE_PROGRAMS.cpp)).toBe('cpp');
  });
});
