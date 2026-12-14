import { describe, expect, it } from 'vitest';
import {
  defaultFlowchartDraft,
  generateFromFlowchart,
  newFlowStep,
  type FlowStep,
} from '@/lib/flowchart/from-builder';
import { parse } from '@/lib/lang';
import { runProgram } from '@/lib/runtime/interpreter';
import { buildFlowchart } from '@/lib/flowchart/build';

function step(partial: Partial<FlowStep> & Pick<FlowStep, 'type' | 'label'>): FlowStep {
  return { id: partial.id ?? `test-${Math.random().toString(36).slice(2)}`, ...partial };
}

describe('flowchart to code', () => {
  it('generates and executes the default grade decision', () => {
    const result = generateFromFlowchart(defaultFlowchartDraft());
    expect(result.ok, result.errors.join(' | ')).toBe(true);
    expect(result.code).toContain('INPUT SCORE');
    expect(result.code).toContain('IF SCORE >= 50 THEN');
    expect(result.code).toContain('PRINT "Pass"');
    expect(result.code).toContain('PRINT "Fail"');
    expect(result.decisionCount).toBe(1);

    const parsed = parse(result.code, 'pseudocode');
    expect(parsed.diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
    expect(runProgram(parsed.program, { inputs: ['75'] }).output).toEqual(['Pass']);
    expect(runProgram(parsed.program, { inputs: ['20'] }).output).toEqual(['Fail']);
  });

  it('generates sequences with process assignments', () => {
    const result = generateFromFlowchart({
      title: 'Double',
      steps: [
        step({ type: 'input', label: 'N' }),
        step({ type: 'process', label: 'RESULT = N * 2' }),
        step({ type: 'output', label: 'RESULT' }),
      ],
    });
    expect(result.ok, result.errors.join(' | ')).toBe(true);
    const parsed = parse(result.code, 'pseudocode');
    const execution = runProgram(parsed.program, { inputs: ['21'] });
    expect(execution.output).toEqual(['42']);
  });

  it('supports nested decisions', () => {
    const result = generateFromFlowchart({
      title: 'Nested',
      steps: [
        step({ type: 'input', label: 'N' }),
        step({
          type: 'decision',
          label: 'N > 0',
          yes: [
            step({
              type: 'decision',
              label: 'N > 10',
              yes: [step({ type: 'output', label: '"big"' })],
              no: [step({ type: 'output', label: '"small"' })],
            }),
          ],
          no: [step({ type: 'output', label: '"negative"' })],
        }),
      ],
    });
    expect(result.ok, result.errors.join(' | ')).toBe(true);
    expect(result.decisionCount).toBe(2);
    const parsed = parse(result.code, 'pseudocode');
    expect(runProgram(parsed.program, { inputs: ['20'] }).output).toEqual(['big']);
    expect(runProgram(parsed.program, { inputs: ['5'] }).output).toEqual(['small']);
    expect(runProgram(parsed.program, { inputs: ['-1'] }).output).toEqual(['negative']);
  });

  it('supports while loops in a flowchart', () => {
    const result = generateFromFlowchart({
      title: 'Countdown',
      steps: [
        step({ type: 'input', label: 'N' }),
        step({
          type: 'while',
          label: 'N > 0',
          body: [
            step({ type: 'output', label: 'N' }),
            step({ type: 'process', label: 'N = N - 1' }),
          ],
        }),
        step({ type: 'output', label: '"Liftoff"' }),
      ],
    });
    expect(result.ok, result.errors.join(' | ')).toBe(true);
    expect(result.loopCount).toBe(1);
    const parsed = parse(result.code, 'pseudocode');
    expect(runProgram(parsed.program, { inputs: ['3'] }).output).toEqual(['3', '2', '1', 'Liftoff']);
  });

  it('produces a flowchart diagram from the generated code', () => {
    const result = generateFromFlowchart(defaultFlowchartDraft());
    const parsed = parse(result.code, 'pseudocode');
    const chart = buildFlowchart(parsed.program);
    expect(chart.nodes.some((node) => node.kind === 'decision')).toBe(true);
    expect(chart.nodes.some((node) => node.kind === 'io')).toBe(true);
  });

  it('rejects invalid process steps', () => {
    const result = generateFromFlowchart({
      title: 'Bad',
      steps: [step({ type: 'process', label: 'do something' })],
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('PROCESS');
  });

  it('rejects an empty flowchart', () => {
    const result = generateFromFlowchart({ title: 'Empty', steps: [] });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('at least one step');
  });

  it('creates a useful step for every type', () => {
    for (const type of ['input', 'output', 'process', 'decision', 'while'] as const) {
      const created = newFlowStep(type);
      expect(created.type).toBe(type);
      expect(created.label.length).toBeGreaterThan(0);
      if (type === 'decision') {
        expect(created.yes).toEqual([]);
        expect(created.no).toEqual([]);
      }
      if (type === 'while') expect(created.body).toEqual([]);
    }
  });
});
