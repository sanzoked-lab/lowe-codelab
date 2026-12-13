import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { convert, detectLanguage, SAMPLE_PROGRAMS } from '@/lib/lang';

function toolAvailable(tool: string): boolean {
  const result = spawnSync(tool, ['--version'], { encoding: 'utf8' });
  return !result.error && result.status === 0;
}

function compileAndRunC(code: string, cpp: boolean): { stdout: string; stderr: string } {
  const compiler = cpp ? 'g++' : 'gcc';
  const args = cpp ? ['-std=c++17', '-O0'] : ['-std=c11', '-Wall', '-Wextra', '-O0'];
  const dir = mkdtempSync(join(tmpdir(), 'lowe-codelab-'));
  try {
    const sourcePath = join(dir, cpp ? 'main.cpp' : 'main.c');
    const executable = join(dir, cpp ? 'main.exe' : 'main.exe');
    writeFileSync(sourcePath, code, 'utf8');
    const compile = spawnSync(compiler, [...args, sourcePath, '-o', executable], { encoding: 'utf8' });
    expect(
      compile.status,
      `${compiler} failed:\n${compile.stdout}\n${compile.stderr}\n--- generated code ---\n${code}`,
    ).toBe(0);
    const run = spawnSync(executable, [], { input: '4\n7\n', encoding: 'utf8' });
    expect(run.status, `program failed:\n${run.stderr}`).toBe(0);
    return { stdout: run.stdout, stderr: run.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runPython(code: string): { stdout: string; stderr: string } {
  const dir = mkdtempSync(join(tmpdir(), 'lowe-codelab-'));
  try {
    const sourcePath = join(dir, 'main.py');
    writeFileSync(sourcePath, code, 'utf8');
    const run = spawnSync('python', [sourcePath], { input: '4\n7\n', encoding: 'utf8' });
    expect(run.status, `python failed:\n${run.stderr}\n--- generated code ---\n${code}`).toBe(0);
    return { stdout: run.stdout, stderr: run.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function balancedBraces(code: string): boolean {
  let depth = 0;
  let inString: string | null = null;
  let escaped = false;
  for (const ch of code) {
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === inString) inString = null;
      continue;
    }
    if (ch === '"' || ch === "'") inString = ch;
    else if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0;
}

describe('language detection', () => {
  it('detects all four sample languages', () => {
    expect(detectLanguage(SAMPLE_PROGRAMS.pseudocode)).toBe('pseudocode');
    expect(detectLanguage(SAMPLE_PROGRAMS.python)).toBe('python');
    expect(detectLanguage(SAMPLE_PROGRAMS.c)).toBe('c');
    expect(detectLanguage(SAMPLE_PROGRAMS.cpp)).toBe('cpp');
  });

  it('falls back to pseudocode for empty input', () => {
    expect(detectLanguage('')).toBe('pseudocode');
    expect(detectLanguage('   \n\n')).toBe('pseudocode');
  });
});

describe('conversion matrix', () => {
  it('converts pseudocode to every target with ok=true', () => {
    for (const target of ['pseudocode', 'c', 'cpp', 'python'] as const) {
      const result = convert(SAMPLE_PROGRAMS.pseudocode, 'pseudocode', target);
      expect(result.ok, `${target}: ${JSON.stringify(result.diagnostics)}`).toBe(true);
      expect(result.sourceLanguage).toBe('pseudocode');
      expect(result.targetLanguage).toBe(target);
      expect(result.code.length).toBeGreaterThan(0);
    }
  });

  it('converts Python to pseudocode and keeps key constructs', () => {
    const result = convert(SAMPLE_PROGRAMS.python, 'python', 'pseudocode');
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.code).toContain('START');
    expect(result.code).toContain('STOP');
    expect(result.code).toContain('INPUT a');
    expect(result.code).toContain('SET total');
    expect(result.code).toContain('PRINT');
  });

  it('converts C to pseudocode and keeps input/assignment/output', () => {
    const result = convert(SAMPLE_PROGRAMS.c, 'c', 'pseudocode');
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.code).toContain('START');
    expect(result.code).toContain('INPUT a');
    expect(result.code).toContain('INPUT b');
    expect(result.code).toContain('SET sum');
    expect(result.code).toContain('PRINT');
    expect(result.code).toContain('Sum:');
  });

  it('converts C++ to pseudocode and keeps input/assignment/output', () => {
    const result = convert(SAMPLE_PROGRAMS.cpp, 'cpp', 'pseudocode');
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.code).toContain('START');
    expect(result.code).toContain('INPUT a');
    expect(result.code).toContain('SET sum');
    expect(result.code).toContain('PRINT');
  });

  it('converts Python to C and preserves input types and output', () => {
    const result = convert(SAMPLE_PROGRAMS.python, 'python', 'c');
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.code).toContain('scanf("%lf"');
    expect(result.code).toContain('printf');
    expect(result.code).toContain('Sum:');
    expect(result.code).toContain('double total');
  });

  it('converts pseudocode to Python with print and int(input())', () => {
    const result = convert(SAMPLE_PROGRAMS.pseudocode, 'pseudocode', 'python');
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.code).toContain('int(input())');
    expect(result.code).toContain('print(');
  });

  it('sets ok=false for malformed source', () => {
    const result = convert('IF x > 1 THEN\nPRINT "x"\n', 'pseudocode', 'c');
    expect(result.ok).toBe(false);
    expect(result.diagnostics.some((diagnostic) => diagnostic.severity === 'error')).toBe(true);
    expect(result.program).not.toBeNull();
  });
});

describe('generated code quality', () => {
  it('keeps C and C++ braces balanced and contains no TODO marker', () => {
    const sources: Array<['pseudocode' | 'python' | 'c' | 'cpp', 'c' | 'cpp']> = [
      ['pseudocode', 'c'],
      ['python', 'c'],
      ['c', 'c'],
      ['pseudocode', 'cpp'],
      ['python', 'cpp'],
      ['cpp', 'cpp'],
    ];
    for (const [from, to] of sources) {
      const result = convert(SAMPLE_PROGRAMS[from], from, to);
      expect(result.ok, `${from}->${to}: ${JSON.stringify(result.diagnostics)}`).toBe(true);
      expect(balancedBraces(result.code), `${from}->${to} braces:\n${result.code}`).toBe(true);
      expect(result.code).not.toMatch(/TODO/i);
      expect(result.code).toContain('Lowe CodeLab');
    }
  });

  it('uses START/STOP and two-space indentation in pseudocode output', () => {
    const result = convert(SAMPLE_PROGRAMS.python, 'python', 'pseudocode');
    expect(result.code).toContain('START');
    expect(result.code).toContain('STOP');
    expect(result.code).toMatch(/\nPRINT/);
    expect(result.code).toMatch(/\nSTART\n/);
  });
});

describe('generated programs compile and run', () => {
  it(
    'compiles and runs C generated from pseudocode',
    () => {
      if (!toolAvailable('gcc')) return;
      const result = convert(SAMPLE_PROGRAMS.pseudocode, 'pseudocode', 'c');
      expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
      const run = compileAndRunC(result.code, false);
      expect(run.stdout).toContain('11');
    },
    30_000,
  );

  it(
    'compiles and runs C regenerated from C',
    () => {
      if (!toolAvailable('gcc')) return;
      const result = convert(SAMPLE_PROGRAMS.c, 'c', 'c');
      expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
      const run = compileAndRunC(result.code, false);
      expect(run.stdout).toContain('11');
    },
    30_000,
  );

  it(
    'compiles and runs C++ generated from pseudocode',
    () => {
      if (!toolAvailable('g++')) return;
      const result = convert(SAMPLE_PROGRAMS.pseudocode, 'pseudocode', 'cpp');
      expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
      const run = compileAndRunC(result.code, true);
      expect(run.stdout).toContain('11');
    },
    30_000,
  );

  it(
    'compiles and runs C++ regenerated from C++',
    () => {
      if (!toolAvailable('g++')) return;
      const result = convert(SAMPLE_PROGRAMS.cpp, 'cpp', 'cpp');
      expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
      const run = compileAndRunC(result.code, true);
      expect(run.stdout).toContain('11');
    },
    30_000,
  );

  it(
    'runs Python generated from C',
    () => {
      if (!toolAvailable('python')) return;
      const result = convert(SAMPLE_PROGRAMS.c, 'c', 'python');
      expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
      const run = runPython(result.code);
      expect(run.stdout).toContain('11');
    },
    30_000,
  );

  it(
    'runs Python generated from Python',
    () => {
      if (!toolAvailable('python')) return;
      const result = convert(SAMPLE_PROGRAMS.python, 'python', 'python');
      expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
      const run = runPython(result.code);
      expect(run.stdout).toContain('11');
    },
    30_000,
  );

  it(
    'emits unindented top-level Python and runs the canonical pseudocode sample',
    () => {
      const source = `START
INPUT A
INPUT B
SUM = A + B
PRINT "The sum is", SUM
STOP
`;
      const result = convert(source, 'pseudocode', 'python');
      expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
      // Every top-level statement must start at column 0.
      expect(result.code).not.toMatch(/^[ \t]+\S/m);
      if (!toolAvailable('python')) return;
      const run = runPython(result.code);
      expect(run.stdout).toContain('The sum is 11');
    },
    30_000,
  );
});
