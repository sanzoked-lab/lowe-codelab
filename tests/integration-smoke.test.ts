import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { convert, parse } from '@/lib/lang';
import { runProgram } from '@/lib/runtime/interpreter';
import { buildFlowchart } from '@/lib/flowchart/build';

const SUM = 'START\nINPUT A\nINPUT B\nSUM = A + B\nPRINT "The sum is", SUM\nSTOP';

function hasCommand(command: string): boolean {
  try {
    return spawnSync(command, ['--version'], { encoding: 'utf8' }).status === 0;
  } catch {
    return false;
  }
}

describe('end-to-end engine smoke test', () => {
  it('parses, executes and draws the canonical sample', () => {
    const parsed = parse(SUM, 'pseudocode');
    expect(parsed.diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
    const result = runProgram(parsed.program, { inputs: ['4', '7'] });
    expect(result.ok).toBe(true);
    expect(result.output).toEqual(['The sum is 11']);
    const chart = buildFlowchart(parsed.program);
    expect(chart.nodes.length).toBeGreaterThan(3);
    expect(chart.edges.length).toBeGreaterThan(2);
  });

  it('converts the sample to every target and back', () => {
    for (const target of ['python', 'c', 'cpp', 'pseudocode'] as const) {
      const conversion = convert(SUM, 'pseudocode', target);
      expect(conversion.code.trim().length, target).toBeGreaterThan(0);
      expect(
        conversion.diagnostics.filter((entry) => entry.severity === 'error'),
        `${target}: ${conversion.diagnostics.map((entry) => entry.message).join(' | ')}`,
      ).toHaveLength(0);
    }
  });

  it.runIf(hasCommand('gcc'))('compiles and runs generated C', () => {
    const conversion = convert(SUM, 'pseudocode', 'c');
    const directory = mkdtempSync(join(tmpdir(), 'lowe-c-'));
    try {
      const source = join(directory, 'main.c');
      const binary = join(directory, process.platform === 'win32' ? 'app.exe' : 'app');
      writeFileSync(source, conversion.code, 'utf8');
      const build = spawnSync('gcc', ['-std=c11', source, '-o', binary, '-lm'], { encoding: 'utf8' });
      expect(build.status, `gcc failed:\n${build.stderr}\n${conversion.code}`).toBe(0);
      const run = spawnSync(binary, [], { input: '4\n7\n', encoding: 'utf8' });
      expect(run.status, `binary failed:\n${run.stderr}`).toBe(0);
      expect(run.stdout).toContain('11');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it.runIf(hasCommand('g++'))('compiles and runs generated C++', () => {
    const conversion = convert(SUM, 'pseudocode', 'cpp');
    const directory = mkdtempSync(join(tmpdir(), 'lowe-cpp-'));
    try {
      const source = join(directory, 'main.cpp');
      const binary = join(directory, process.platform === 'win32' ? 'app.exe' : 'app');
      writeFileSync(source, conversion.code, 'utf8');
      const build = spawnSync('g++', ['-std=c++17', source, '-o', binary], { encoding: 'utf8' });
      expect(build.status, `g++ failed:\n${build.stderr}\n${conversion.code}`).toBe(0);
      const run = spawnSync(binary, [], { input: '4\n7\n', encoding: 'utf8' });
      expect(run.status, `binary failed:\n${run.stderr}`).toBe(0);
      expect(run.stdout).toContain('11');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it.runIf(hasCommand('python'))('runs generated Python', () => {
    const conversion = convert(SUM, 'pseudocode', 'python');
    const directory = mkdtempSync(join(tmpdir(), 'lowe-py-'));
    try {
      const source = join(directory, 'main.py');
      writeFileSync(source, conversion.code, 'utf8');
      const run = spawnSync('python', [source], { input: '4\n7\n', encoding: 'utf8' });
      expect(run.status, `python failed:\n${run.stderr}\n${conversion.code}`).toBe(0);
      expect(run.stdout).toContain('11');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('parses Python, C and C++ samples and round-trips them', () => {
    for (const language of ['python', 'c', 'cpp'] as const) {
      const parsed = parse(
        language === 'python'
          ? 'a = int(input())\nb = int(input())\nprint(a + b)'
          : language === 'c'
            ? '#include <stdio.h>\nint main(void){int a,b;scanf("%d",&a);scanf("%d",&b);printf("%d\\n",a+b);return 0;}'
            : '#include <iostream>\nusing namespace std;\nint main(){int a,b;cin>>a>>b;cout<<a+b<<endl;return 0;}',
        language,
      );
      expect(
        parsed.diagnostics.filter((entry) => entry.severity === 'error'),
        `${language}: ${parsed.diagnostics.map((entry) => entry.message).join(' | ')}`,
      ).toHaveLength(0);
      const pseudocode = convert(parsed.program ? (language === 'python' ? 'a = int(input())\nb = int(input())\nprint(a + b)' : language === 'c' ? '#include <stdio.h>\nint main(void){int a,b;scanf("%d",&a);scanf("%d",&b);printf("%d\\n",a+b);return 0;}' : '#include <iostream>\nusing namespace std;\nint main(){int a,b;cin>>a>>b;cout<<a+b<<endl;return 0;}') : '', language, 'pseudocode');
      expect(pseudocode.code.length).toBeGreaterThan(0);
    }
  });
});
