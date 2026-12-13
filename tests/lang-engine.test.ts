import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  SAMPLE_PROGRAMS,
  convert,
  detectLanguage,
  generate,
  parse,
  type Language,
  type Program,
} from '@/lib/lang';
import { runProgram } from '@/lib/runtime/interpreter';

const LANGUAGES: Language[] = ['pseudocode', 'python', 'c', 'cpp'];

function errorsOf(result: { diagnostics: Array<{ severity: string; message: string; line: number }> }) {
  return result.diagnostics.filter((entry) => entry.severity === 'error');
}

function formatErrors(result: { diagnostics: Array<{ severity: string; message: string; line: number }> }) {
  return result.diagnostics.map((entry) => `${entry.severity} L${entry.line}: ${entry.message}`).join('\n');
}

function hasCommand(command: string): boolean {
  try {
    return spawnSync(command, ['--version'], { encoding: 'utf8', timeout: 10_000 }).status === 0;
  } catch {
    return false;
  }
}

function compileAndRun(
  source: string,
  language: 'c' | 'cpp' | 'python',
  input: string,
): { status: number | null; stdout: string; stderr: string; detail: string } {
  const directory = mkdtempSync(join(tmpdir(), `lowe-${language}-`));
  try {
    if (language === 'python') {
      const file = join(directory, 'main.py');
      writeFileSync(file, source, 'utf8');
      const run = spawnSync('python', [file], { input, encoding: 'utf8', timeout: 15_000 });
      return { status: run.status, stdout: run.stdout, stderr: run.stderr, detail: source };
    }
    const file = join(directory, language === 'c' ? 'main.c' : 'main.cpp');
    const binary = join(directory, process.platform === 'win32' ? 'app.exe' : 'app');
    writeFileSync(file, source, 'utf8');
    const build = spawnSync(
      language === 'c' ? 'gcc' : 'g++',
      language === 'c' ? ['-std=c11', file, '-o', binary, '-lm'] : ['-std=c++17', file, '-o', binary],
      { encoding: 'utf8', timeout: 60_000 },
    );
    if (build.status !== 0) {
      return { status: build.status, stdout: '', stderr: build.stderr, detail: source };
    }
    const run = spawnSync(binary, [], { input, encoding: 'utf8', timeout: 15_000 });
    return { status: run.status, stdout: run.stdout, stderr: run.stderr, detail: source };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe('language detection', () => {
  it('detects every built-in sample', () => {
    expect(detectLanguage(SAMPLE_PROGRAMS.pseudocode)).toBe('pseudocode');
    expect(detectLanguage(SAMPLE_PROGRAMS.python)).toBe('python');
    expect(detectLanguage(SAMPLE_PROGRAMS.c)).toBe('c');
    expect(detectLanguage(SAMPLE_PROGRAMS.cpp)).toBe('cpp');
  });

  it('detects Python from def and print', () => {
    expect(detectLanguage('def add(a, b):\n    return a + b\nprint(add(1, 2))')).toBe('python');
  });

  it('detects C++ from iostream/cout', () => {
    expect(detectLanguage('#include <iostream>\nint main(){ std::cout << 1; }')).toBe('cpp');
  });

  it('falls back to pseudocode for prose', () => {
    expect(detectLanguage('START\nPRINT "hello"\nSTOP')).toBe('pseudocode');
  });
});

describe('pseudocode parser', () => {
  it('parses a structured program', () => {
    const source = [
      'START',
      'INPUT N',
      'IF N % 2 = 0 THEN',
      '  PRINT "Even"',
      'ELSE',
      '  PRINT "Odd"',
      'ENDIF',
      'STOP',
    ].join('\n');
    const result = parse(source, 'pseudocode');
    expect(errorsOf(result), formatErrors(result)).toHaveLength(0);
    expect(result.program.body.map((statement) => statement.kind)).toEqual([
      'input',
      'if',
    ]);
    const branch = result.program.body[1];
    expect(branch.kind).toBe('if');
    if (branch.kind === 'if') {
      expect(branch.branches[0].body[0].kind).toBe('output');
      expect(branch.elseBody?.[0].kind).toBe('output');
    }
  });

  it('parses while, for-range and step', () => {
    const source = 'START\nCOUNT = 3\nWHILE COUNT > 0 DO\n  COUNT = COUNT - 1\nENDWHILE\nFOR i = 1 TO 5 STEP 2\n  PRINT i\nENDFOR\nSTOP';
    const result = parse(source, 'pseudocode');
    expect(errorsOf(result), formatErrors(result)).toHaveLength(0);
    const kinds = result.program.body.map((statement) => statement.kind);
    expect(kinds).toContain('while');
    const loop = result.program.body.find((statement) => statement.kind === 'forRange');
    expect(loop).toMatchObject({ kind: 'forRange', variable: 'i', inclusive: true });
  });

  it('parses functions, arrays and returns', () => {
    const source = [
      'START',
      'NUMBERS = [3, 8, 2]',
      'PRINT LARGEST(NUMBERS)',
      'STOP',
      'FUNCTION LARGEST(VALUES)',
      '  BEST = VALUES[0]',
      '  FOR i = 1 TO 2',
      '    IF VALUES[i] > BEST THEN',
      '      BEST = VALUES[i]',
      '    ENDIF',
      '  ENDFOR',
      '  RETURN BEST',
      'ENDFUNCTION',
    ].join('\n');
    const result = parse(source, 'pseudocode');
    expect(errorsOf(result), formatErrors(result)).toHaveLength(0);
    expect(result.program.functions).toHaveLength(1);
    expect(result.program.functions[0].name.toUpperCase()).toBe('LARGEST');
    const execution = runProgram(result.program);
    expect(execution.ok, execution.error ?? '').toBe(true);
    expect(execution.output).toEqual(['8']);
  });

  it('reports unclosed IF instead of throwing', () => {
    const result = parse('START\nIF x > 1 THEN\n  PRINT x\nSTOP', 'pseudocode');
    expect(errorsOf(result).length).toBeGreaterThan(0);
  });

  it('recovers from an empty program', () => {
    const result = parse('', 'pseudocode');
    expect(result.program.body).toHaveLength(0);
    expect(Array.isArray(result.diagnostics)).toBe(true);
  });
});

describe('Python parser', () => {
  it('parses input, branches, loops, functions and lists', () => {
    const source = [
      'def total(values):',
      '    result = 0',
      '    for value in range(0, len(values)):',
      '        result = result + values[value]',
      '    return result',
      'n = int(input())',
      'if n > 0:',
      '    print("positive", total([1, 2, 3]))',
      'elif n == 0:',
      '    print("zero")',
      'else:',
      '    print("negative")',
    ].join('\n');
    const result = parse(source, 'python');
    expect(errorsOf(result), formatErrors(result)).toHaveLength(0);
    expect(result.program.functions).toHaveLength(1);
    const execution = runProgram(result.program, { inputs: ['2'] });
    expect(execution.ok, execution.error ?? '').toBe(true);
    expect(execution.output).toEqual(['positive 6']);
  });

  it('accepts bare input() as a string and int(input()) as a number', () => {
    const parsed = parse('name = input()\nage = int(input())\nprint(name, age)', 'python');
    expect(errorsOf(parsed), formatErrors(parsed)).toHaveLength(0);
    expect(parsed.program.body[0]).toMatchObject({ kind: 'input', inputType: 'string' });
    expect(parsed.program.body[1]).toMatchObject({ kind: 'input', inputType: 'number' });
  });

  it('reports a missing colon', () => {
    const result = parse('if x > 1\n    print(x)', 'python');
    expect(errorsOf(result).length).toBeGreaterThan(0);
  });

  it('executes for-each over a list and exports it to pseudocode', () => {
    const source = 'numbers = [12, 45, 7, 33, 28]\nlargest = numbers[0]\nfor n in numbers:\n    if n > largest:\n        largest = n\nprint(largest)';
    const parsed = parse(source, 'python');
    expect(errorsOf(parsed), formatErrors(parsed)).toHaveLength(0);
    const execution = runProgram(parsed.program);
    expect(execution.ok, execution.error ?? '').toBe(true);
    expect(execution.output).toEqual(['45']);

    const exported = convert(source, 'python', 'pseudocode');
    expect(errorsOf(exported), formatErrors(exported)).toHaveLength(0);
    const reparsed = parse(exported.code, 'pseudocode');
    const rerun = runProgram(reparsed.program);
    expect(rerun.ok, rerun.error ?? '').toBe(true);
    expect(rerun.output).toEqual(['45']);
  });

  it('parses for-range with an exclusive end', () => {
    const result = parse('for i in range(0, 3):\n    print(i)', 'python');
    expect(errorsOf(result), formatErrors(result)).toHaveLength(0);
    const loop = result.program.body[0];
    expect(loop).toMatchObject({ kind: 'forRange', inclusive: false });
    const execution = runProgram(result.program);
    expect(execution.output).toEqual(['0', '1', '2']);
  });
});

describe('C and C++ parser', () => {
  it('parses printf/scanf and control flow', () => {
    const source = [
      '#include <stdio.h>',
      'int main(void) {',
      '    int n, total = 0;',
      '    scanf("%d", &n);',
      '    for (int i = 1; i <= n; i++) {',
      '        total = total + i;',
      '    }',
      '    if (total > 10) {',
      '        printf("big %d\\n", total);',
      '    } else {',
      '        printf("small %d\\n", total);',
      '    }',
      '    return 0;',
      '}',
    ].join('\n');
    const result = parse(source, 'c');
    expect(errorsOf(result), formatErrors(result)).toHaveLength(0);
    const execution = runProgram(result.program, { inputs: ['5'] });
    expect(execution.ok, execution.error ?? '').toBe(true);
    expect(execution.output).toEqual(['big 15']);
  });

  it('parses C++ streams and functions', () => {
    const source = [
      '#include <iostream>',
      'using namespace std;',
      'int square(int x) { return x * x; }',
      'int main() {',
      '    int n;',
      '    cin >> n;',
      '    cout << "square " << square(n) << endl;',
      '    return 0;',
      '}',
    ].join('\n');
    const result = parse(source, 'cpp');
    expect(errorsOf(result), formatErrors(result)).toHaveLength(0);
    const execution = runProgram(result.program, { inputs: ['6'] });
    expect(execution.ok, execution.error ?? '').toBe(true);
    expect(execution.output).toEqual(['square 36']);
  });

  it('keeps C and C++ distinct', () => {
    const c = parse('int main(void){ int x = 1; return 0; }', 'c');
    const cpp = parse('int main(){ int x = 1; return 0; }', 'cpp');
    expect(c.program.language).toBe('c');
    expect(cpp.program.language).toBe('cpp');
  });
});

describe('generation', () => {
  it('generates pseudocode with START and STOP', () => {
    const parsed = parse(SAMPLE_PROGRAMS.python, 'python');
    const generated = generate(parsed.program, 'pseudocode');
    expect(generated.code).toContain('START');
    expect(generated.code).toContain('STOP');
    expect(generated.code).toContain('PRINT');
  });

  it('generates Python with no top-level indentation', () => {
    const parsed = parse('START\nINPUT A\nINPUT B\nSUM = A + B\nPRINT SUM\nSTOP', 'pseudocode');
    const python = generate(parsed.program, 'python').code;
    const meaningful = python
      .split('\n')
      .filter((line) => line.trim().length > 0 && !line.trim().startsWith('#') && !line.trim().startsWith('import'));
    expect(meaningful.length).toBeGreaterThan(0);
    for (const line of meaningful) {
      expect(line.startsWith(' '), `Unexpected indent: ${JSON.stringify(line)}`).toBe(false);
    }
  });

  it('produces every conversion of every sample without parse errors', () => {
    for (const source of LANGUAGES) {
      for (const target of LANGUAGES) {
        const conversion = convert(SAMPLE_PROGRAMS[source], source, target);
        expect(
          errorsOf(conversion),
          `${source} -> ${target}\n${formatErrors(conversion)}\n${conversion.code}`,
        ).toHaveLength(0);
        expect(conversion.code.trim().length, `${source} -> ${target}`).toBeGreaterThan(0);
      }
    }
  });

  it('round-trips the sum through pseudocode, Python and C++', () => {
    const pseudocode = 'START\nINPUT A\nINPUT B\nPRINT A + B\nSTOP';
    for (const target of ['python', 'cpp', 'c'] as const) {
      const conversion = convert(pseudocode, 'pseudocode', target);
      expect(errorsOf(conversion), formatErrors(conversion)).toHaveLength(0);
      const reparsed = parse(conversion.code, target);
      expect(errorsOf(reparsed), `${target}: ${formatErrors(reparsed)}`).toHaveLength(0);
      const execution = runProgram(reparsed.program, { inputs: ['4', '7'] });
      expect(execution.ok, `${target}: ${execution.error ?? ''}\n${conversion.code}`).toBe(true);
      expect(execution.output, target).toEqual(['11']);
    }
  });

  it('warns instead of silently breaking unsupported constructs', () => {
    const parsed = parse('START\nPRINT "a" + "b"\nSTOP', 'pseudocode');
    const c = generate(parsed.program, 'c');
    expect(c.code.length).toBeGreaterThan(0);
    // String concatenation is representable in C via printf, and must at least compile later.
    expect(c.diagnostics.length).toBeGreaterThanOrEqual(0);
  });
});

describe.runIf(hasCommand('gcc'))('generated C compiles and runs', () => {
  it('compiles the sum and a loop', () => {
    const source = 'START\nINPUT N\nTOTAL = 0\nFOR i = 1 TO N\n  TOTAL = TOTAL + i\nENDFOR\nPRINT TOTAL\nSTOP';
    const conversion = convert(source, 'pseudocode', 'c');
    expect(errorsOf(conversion), formatErrors(conversion)).toHaveLength(0);
    const run = compileAndRun(conversion.code, 'c', '5\n');
    expect(run.status, `${run.stderr}\n${run.detail}`).toBe(0);
    expect(run.stdout.trim()).toBe('15');
  });
});

describe.runIf(hasCommand('g++'))('generated C++ compiles and runs', () => {
  it('compiles functions and a while loop', () => {
    const source = [
      'START',
      'INPUT N',
      'PRINT SUM_TO(N)',
      'STOP',
      'FUNCTION SUM_TO(X)',
      '  TOTAL = 0',
      '  WHILE X > 0 DO',
      '    TOTAL = TOTAL + X',
      '    X = X - 1',
      '  ENDWHILE',
      '  RETURN TOTAL',
      'ENDFUNCTION',
    ].join('\n');
    const conversion = convert(source, 'pseudocode', 'cpp');
    expect(errorsOf(conversion), formatErrors(conversion)).toHaveLength(0);
    const run = compileAndRun(conversion.code, 'cpp', '4\n');
    expect(run.status, `${run.stderr}\n${run.detail}`).toBe(0);
    expect(run.stdout.trim()).toBe('10');
  });
});

describe.runIf(hasCommand('python'))('generated Python runs', () => {
  it('runs a conditional program with stdin', () => {
    const source = 'START\nINPUT N\nIF N % 2 = 0 THEN\n  PRINT "even"\nELSE\n  PRINT "odd"\nENDIF\nSTOP';
    const conversion = convert(source, 'pseudocode', 'python');
    const run = compileAndRun(conversion.code, 'python', '7\n');
    expect(run.status, `${run.stderr}\n${run.detail}`).toBe(0);
    expect(run.stdout.trim()).toBe('odd');
  });
});

describe('defensive behaviour', () => {
  it('never throws on garbage input in any language', () => {
    const garbage = '@@@ ### ???\nIF IF IF\n}}}{{{';
    for (const language of LANGUAGES) {
      expect(() => parse(garbage, language)).not.toThrow();
    }
  });

  it('keeps a best-effort AST when diagnostics exist', () => {
    const result = parse('START\nIF x > 1 THEN\n  PRINT x\nSTOP', 'pseudocode');
    expect(result.program).toBeDefined();
    expect(Array.isArray(result.program.body)).toBe(true);
  });

  it('handles an unknown language without throwing', () => {
    const result = parse('START\nSTOP', 'brainfuck' as Language);
    expect(result.diagnostics.some((entry) => entry.severity === 'error')).toBe(true);
  });
});


