import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SEED_DATA } from '@/lib/data/seed';
import { convert, parse } from '@/lib/lang';
import { runProgram } from '@/lib/runtime/interpreter';

function commandWorks(command: string): boolean {
  try {
    return spawnSync(command, ['--version'], { encoding: 'utf8', timeout: 10_000 }).status === 0;
  } catch {
    return false;
  }
}

const HAS_GCC = commandWorks('gcc');
const HAS_GPP = commandWorks('g++');
const HAS_PYTHON = commandWorks('python');

function syntaxCheck(source: string, language: 'c' | 'cpp' | 'python'): { ok: boolean; output: string } {
  const directory = mkdtempSync(join(tmpdir(), `lowe-content-${language}-`));
  try {
    if (language === 'python') {
      const file = join(directory, 'main.py');
      writeFileSync(file, source, 'utf8');
      const result = spawnSync('python', ['-m', 'py_compile', file], { encoding: 'utf8', timeout: 20_000 });
      return { ok: result.status === 0, output: `${result.stdout}\n${result.stderr}` };
    }
    const file = join(directory, language === 'c' ? 'main.c' : 'main.cpp');
    writeFileSync(file, source, 'utf8');
    const result = spawnSync(
      language === 'c' ? 'gcc' : 'g++',
      language === 'c' ? ['-std=c11', '-fsyntax-only', file] : ['-std=c++17', '-fsyntax-only', file],
      { encoding: 'utf8', timeout: 30_000 },
    );
    return { ok: result.status === 0, output: `${result.stdout}\n${result.stderr}` };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function codeBlocks() {
  return SEED_DATA.lessons.flatMap((lesson) =>
    lesson.blocks
      .filter((block): block is Extract<typeof block, { type: 'code' | 'flowchart' }> => block.type === 'code' || block.type === 'flowchart')
      .map((block) => ({ lesson: lesson.title, block })),
  );
}

describe('lesson content', () => {
  it('every code and flowchart example parses', () => {
    for (const { lesson, block } of codeBlocks()) {
      const parsed = parse(block.code, block.type === 'flowchart' ? 'pseudocode' : block.language);
      const errors = parsed.diagnostics.filter((entry) => entry.severity === 'error');
      expect(errors, `${lesson} / ${block.title}: ${JSON.stringify(errors)}`).toHaveLength(0);
    }
  });

  it('lesson examples produce the advertised output', () => {
    const cases: Array<{ id: string; inputs: string[]; expected: string[] }> = [
      { id: 'l1-b3', inputs: ['4', '7'], expected: ['The sum is 11'] },
      { id: 'l2-b2', inputs: ['4'], expected: ['Even'] },
      { id: 'l2-b2', inputs: ['7'], expected: ['Odd'] },
      { id: 'l3-b2', inputs: [], expected: ['1', '2', '3', '4', '5'] },
      { id: 'l3-b4', inputs: [], expected: ['5', '4', '3', '2', '1', 'Liftoff!'] },
      { id: 'l4-b2', inputs: ['5'], expected: ['25'] },
      { id: 'l5-b2', inputs: [], expected: ['72', '91'] },
      { id: 'l5-b4', inputs: [], expected: ['Total: 108'] },
      { id: 'l5-b6', inputs: [], expected: ['45'] },
    ];

    for (const entry of cases) {
      const block = SEED_DATA.lessons.flatMap((lesson) => lesson.blocks).find((item) => item.id === entry.id);
      expect(block, entry.id).toBeDefined();
      if (!block || block.type !== 'code') continue;
      const parsed = parse(block.code, block.language);
      const execution = runProgram(parsed.program, { inputs: entry.inputs });
      expect(execution.ok, `${entry.id}: ${execution.error ?? ''}`).toBe(true);
      expect(execution.output, entry.id).toEqual(entry.expected);
    }
  });

  it('every published assignment starter parses', () => {
    for (const assignment of SEED_DATA.assignments.filter((item) => item.published)) {
      const parsed = parse(assignment.starterCode, assignment.language);
      const errors = parsed.diagnostics.filter((entry) => entry.severity === 'error');
      expect(errors, `${assignment.title}: ${JSON.stringify(errors)}`).toHaveLength(0);
    }
  });

  it('every lesson challenge starter parses (or is an intentional TODO)', () => {
    const intentionallyIncomplete = new Set(['l1-b8', 'l2-b7']);
    for (const lesson of SEED_DATA.lessons) {
      for (const block of lesson.blocks) {
        if (block.type !== 'challenge') continue;
        const parsed = parse(block.starterCode, block.language);
        const errors = parsed.diagnostics.filter((entry) => entry.severity === 'error');
        if (intentionallyIncomplete.has(block.id)) continue;
        expect(errors, `${lesson.title} / ${block.title}: ${JSON.stringify(errors)}`).toHaveLength(0);
      }
    }
  });
});

describe('lesson examples convert and compile', () => {
  const pseudocodeBlocks = codeBlocks().filter(({ block }) => block.type === 'code' && block.language === 'pseudocode');

  it('converts every pseudocode example to Python, C and C++ without errors', () => {
    for (const { lesson, block } of pseudocodeBlocks) {
      for (const target of ['python', 'c', 'cpp'] as const) {
        const conversion = convert(block.code, 'pseudocode', target);
        const errors = conversion.diagnostics.filter((entry) => entry.severity === 'error');
        expect(errors, `${lesson} / ${block.title} -> ${target}: ${JSON.stringify(errors)}\n${conversion.code}`).toHaveLength(0);
      }
    }
  });

  it.runIf(HAS_PYTHON)('generated Python from every example compiles', () => {
    for (const { lesson, block } of pseudocodeBlocks) {
      const conversion = convert(block.code, 'pseudocode', 'python');
      const check = syntaxCheck(conversion.code, 'python');
      expect(check.ok, `${lesson} / ${block.title}:\n${check.output}\n${conversion.code}`).toBe(true);
    }
  });

  it.runIf(HAS_GCC)('generated C from every example compiles', () => {
    for (const { lesson, block } of pseudocodeBlocks) {
      const conversion = convert(block.code, 'pseudocode', 'c');
      const check = syntaxCheck(conversion.code, 'c');
      expect(check.ok, `${lesson} / ${block.title}:\n${check.output}\n${conversion.code}`).toBe(true);
    }
  });

  it.runIf(HAS_GPP)('generated C++ from every example compiles', () => {
    for (const { lesson, block } of pseudocodeBlocks) {
      const conversion = convert(block.code, 'pseudocode', 'cpp');
      const check = syntaxCheck(conversion.code, 'cpp');
      expect(check.ok, `${lesson} / ${block.title}:\n${check.output}\n${conversion.code}`).toBe(true);
    }
  });
});
