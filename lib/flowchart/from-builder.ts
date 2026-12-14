import { parse } from '@/lib/lang';

export type FlowStepType = 'input' | 'output' | 'process' | 'decision' | 'while';

export interface FlowStep {
  id: string;
  type: FlowStepType;
  label: string;
  /** Decision: steps when the condition is true. */
  yes?: FlowStep[];
  /** Decision: steps when the condition is false. */
  no?: FlowStep[];
  /** While: repeated steps. */
  body?: FlowStep[];
}

export interface FlowchartDraft {
  title: string;
  steps: FlowStep[];
}

export interface FlowchartGeneration {
  ok: boolean;
  code: string;
  errors: string[];
  stepCount: number;
  decisionCount: number;
  loopCount: number;
}

export function defaultFlowchartDraft(): FlowchartDraft {
  return {
    title: 'Grade check',
    steps: [
      { id: 'flow-input-score', type: 'input', label: 'SCORE' },
      {
        id: 'flow-decision-grade',
        type: 'decision',
        label: 'SCORE >= 50',
        yes: [{ id: 'flow-pass', type: 'output', label: '"Pass"' }],
        no: [{ id: 'flow-fail', type: 'output', label: '"Fail"' }],
      },
    ],
  };
}

let idCounter = 0;

export function newFlowStep(type: FlowStepType): FlowStep {
  idCounter += 1;
  const base: FlowStep = {
    id: `flow-${Date.now().toString(36)}-${idCounter}`,
    type,
    label:
      type === 'input'
        ? 'N'
        : type === 'output'
          ? 'N'
          : type === 'process'
            ? 'TOTAL = 0'
            : type === 'decision'
              ? 'N > 0'
              : 'N > 0',
  };
  if (type === 'decision') {
    base.yes = [];
    base.no = [];
  }
  if (type === 'while') base.body = [];
  return base;
}

function indent(level: number): string {
  return '  '.repeat(level);
}

function emitSteps(steps: FlowStep[], level: number, errors: string[], counts: { steps: number; decisions: number; loops: number }): string[] {
  const lines: string[] = [];
  for (const step of steps) {
    counts.steps += 1;
    const label = step.label.trim();
    switch (step.type) {
      case 'input': {
        if (!/^[A-Za-z_]\w*$/.test(label)) {
          errors.push(`INPUT needs a variable name, received “${label}”.`);
          break;
        }
        lines.push(`${indent(level)}INPUT ${label}`);
        break;
      }
      case 'output': {
        if (!label) {
          errors.push('OUTPUT needs a value or expression.');
          break;
        }
        lines.push(`${indent(level)}PRINT ${label}`);
        break;
      }
      case 'process': {
        if (!/^[A-Za-z_]\w*\s*(=|\+=|-=|\*=|\/=|%=)\s*.+$/.test(label)) {
          errors.push(`PROCESS must be an assignment, received “${label}”.`);
          break;
        }
        lines.push(`${indent(level)}${label}`);
        break;
      }
      case 'decision': {
        counts.decisions += 1;
        if (!label) {
          errors.push('DECISION needs a condition, for example SCORE >= 50.');
          break;
        }
        lines.push(`${indent(level)}IF ${label} THEN`);
        const yes = emitSteps(step.yes ?? [], level + 1, errors, counts);
        if (yes.length > 0) lines.push(...yes);
        else lines.push(`${indent(level + 1)}// no steps`);
        lines.push(`${indent(level)}ELSE`);
        const no = emitSteps(step.no ?? [], level + 1, errors, counts);
        if (no.length > 0) lines.push(...no);
        else lines.push(`${indent(level + 1)}// no steps`);
        lines.push(`${indent(level)}ENDIF`);
        break;
      }
      case 'while': {
        counts.loops += 1;
        if (!label) {
          errors.push('WHILE needs a condition, for example N > 0.');
          break;
        }
        lines.push(`${indent(level)}WHILE ${label} DO`);
        const body = emitSteps(step.body ?? [], level + 1, errors, counts);
        if (body.length > 0) lines.push(...body);
        else lines.push(`${indent(level + 1)}// no steps`);
        lines.push(`${indent(level)}ENDWHILE`);
        break;
      }
    }
  }
  return lines;
}

/**
 * Compile a flowchart tree into structured pseudocode. The generated program
 * is parsed to guarantee that the diagram is executable, not just pretty.
 */
export function generateFromFlowchart(draft: FlowchartDraft): FlowchartGeneration {
  const errors: string[] = [];
  const counts = { steps: 0, decisions: 0, loops: 0 };
  const body = emitSteps(draft.steps, 0, errors, counts);

  if (draft.steps.length === 0) {
    errors.push('Add at least one step to the flowchart.');
  }

  const lines = ['START', ...body, 'STOP'];
  const code = `${lines.join('\n')}\n`;

  if (errors.length === 0) {
    const parsed = parse(code, 'pseudocode');
    for (const diagnostic of parsed.diagnostics) {
      if (diagnostic.severity === 'error') {
        errors.push(`Line ${diagnostic.line}: ${diagnostic.message}`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    code,
    errors,
    stepCount: counts.steps,
    decisionCount: counts.decisions,
    loopCount: counts.loops,
  };
}
