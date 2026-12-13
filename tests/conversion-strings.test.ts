import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { convert, parse } from '@/lib/lang';
import { runProgram } from '@/lib/runtime/interpreter';

function available(command: string): boolean {
  try {
    return spawnSync(command, ['--version'], { encoding: 'utf8', timeout: 10_000 }).status === 0;
  } catch {
    return false;
  }
}

function compileRun(source: string, language: 'c' | 'cpp', input: string) {
  const directory = mkdtempSync(join(tmpdir(), `lowe-str-${language}-`));
  try {
    const file = join(directory, language === 'c' ? 'main.c' : 'main.cpp');
    const binary = join(directory, process.platform === 'win32' ? 'app.exe' : 'app');
    writeFileSync(file, source, 'utf8');
    const compiler = language === 'c' ? 'gcc' : 'g++';
    const args =
      language === 'c'
        ? ['-std=c11', '-O0', file, '-o', binary, '-lm']
        : ['-std=c++17', '-O0', file, '-o', binary];
    const build = spawnSync(compiler, args, { encoding: 'utf8', timeout: 60_000 });
    if (build.status !== 0) return { ok: false, output: build.stderr, stdout: '' };
    const run = spawnSync(binary, [], { input, encoding: 'utf8', timeout: 15_000 });
    return { ok: run.status === 0, output: run.stderr, stdout: run.stdout };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const PYTHON = 'name = input()\ngreeting = "Hello, " + name\nprint(greeting)';

describe('string conversion', () => {
  it('executes the Python string program in the interpreter', () => {
    const parsed = parse(PYTHON, 'python');
    expect(parsed.diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
    const execution = runProgram(parsed.program, { inputs: ['Ada'] });
    expect(execution.ok, execution.error ?? '').toBe(true);
    expect(execution.output).toEqual(['Hello, Ada']);
  });

  it('converts strings to pseudocode and back', () => {
    const converted = convert(PYTHON, 'python', 'pseudocode');
    expect(converted.diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
    const parsed = parse(converted.code, 'pseudocode');
    const execution = runProgram(parsed.program, { inputs: ['Ada'] });
    expect(execution.ok, execution.error ?? '').toBe(true);
    expect(execution.output).toEqual(['Hello, Ada']);
  });

  it.runIf(available('gcc'))('compiles and runs generated C string handling', () => {
    const converted = convert(PYTHON, 'python', 'c');
    expect(converted.diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
    const result = compileRun(converted.code, 'c', 'Ada\n');
    expect(result.ok, `${result.output}\n${converted.code}`).toBe(true);
    expect(result.stdout).toContain('Hello, Ada');
  });

  it.runIf(available('g++'))('compiles and runs generated C++ string handling', () => {
    const converted = convert(PYTHON, 'python', 'cpp');
    expect(converted.diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
    const result = compileRun(converted.code, 'cpp', 'Ada\n');
    expect(result.ok, `${result.output}\n${converted.code}`).toBe(true);
    expect(result.stdout).toContain('Hello, Ada');
  });
});
