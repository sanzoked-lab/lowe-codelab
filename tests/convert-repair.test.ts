import { describe, expect, it } from 'vitest';
import { convertWithRepair, parse, SAMPLE_PROGRAMS } from '@/lib/lang';

describe('repair-first conversion', () => {
  it('repairs incomplete pseudocode before converting', () => {
    const result = convertWithRepair('IF X > 1 THEN\nPRINT X\n', 'pseudocode', 'python');
    expect(result.sourceRepaired).toBe(true);
    expect(result.code).toContain('if (X > 1):');
    expect(parse(result.code, 'python').diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
    expect(result.ok).toBe(true);
  });

  it('converts flat Python to valid C after repair', () => {
    const result = convertWithRepair('x = 4\nif x > 0:\nprint("yes")', 'python', 'c');
    expect(result.sourceRepaired).toBe(true);
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(parse(result.code, 'c').diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
  });

  it('repairs C snippets before converting to Python', () => {
    const result = convertWithRepair('printf("hi");', 'c', 'python');
    expect(result.sourceRepaired).toBe(true);
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.code).toContain('print(');
    expect(parse(result.code, 'python').diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
  });

  it('produces a valid target for every language sample pair', () => {
    const languages = ['pseudocode', 'python', 'c', 'cpp'] as const;
    for (const from of languages) {
      for (const to of languages) {
        if (from === to) continue;
        const result = convertWithRepair(SAMPLE_PROGRAMS[from], from, to);
        expect(result.ok, `${from}->${to}: ${JSON.stringify(result.diagnostics)}`).toBe(true);
        expect(parse(result.code, to).diagnostics.filter((entry) => entry.severity === 'error'), `${from}->${to}`).toHaveLength(0);
      }
    }
  });

  it('does not report repair for valid samples', () => {
    for (const language of ['pseudocode', 'python', 'c', 'cpp'] as const) {
      const target = language === 'python' ? 'c' : 'python';
      const result = convertWithRepair(SAMPLE_PROGRAMS[language], language, target);
      expect(result.ok, `${language}->${target}: ${JSON.stringify(result.diagnostics)}`).toBe(true);
      expect(result.sourceRepaired, language).toBe(false);
    }
  });
});




