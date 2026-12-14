import { parse } from '@/lib/lang';
import { runProgram } from '@/lib/runtime/interpreter';
import type { CellValue } from '@/lib/runtime/types';

export type FormulaLoopMode = 'repeat' | 'while';

export interface FormulaInput {
  /** The repeated assignment, e.g. `total = total + i`. */
  formula: string;
  /** The statement that advances the loop, e.g. `i = i + 1` or `i++`. */
  increment: string;
  /** One assignment per line, e.g. `total = 0\ni = 1`. */
  initial: string;
  loopMode: FormulaLoopMode;
  /** Used when loopMode is `repeat`. */
  repeat: number;
  /** Used when loopMode is `while`. */
  condition: string;
  /** Expression to print. Defaults to the formula target. */
  output: string;
}

export interface FormulaVariable {
  name: string;
  value: string;
}

export interface FormulaResult {
  ok: boolean;
  code: string;
  target: string;
  output: string;
  errors: string[];
  warnings: string[];
  explanation: string[];
  loop: {
    mode: FormulaLoopMode;
    label: string;
    iterations: number | null;
  };
  variables: FormulaVariable[];
  execution: {
    output: string[];
    steps: number;
    error: string | null;
  };
  complexity: string;
  summary: string;
}

export const DEFAULT_FORMULA: FormulaInput = {
  formula: 'total = total + i',
  increment: 'i = i + 1',
  initial: 'total = 0\ni = 1',
  loopMode: 'repeat',
  repeat: 5,
  condition: 'i <= 5',
  output: 'total',
};

interface Assignment {
  name: string;
  op: string;
  expression: string;
  code: string;
}

function normaliseAssignment(raw: string): Assignment | null {
  const value = raw.trim().replace(/;+$/, '').trim();
  if (!value) return null;

  const increment = value.match(/^([A-Za-z_]\w*)\s*(\+\+|--)$/);
  if (increment) {
    const op = increment[2] === '++' ? '+=' : '-=';
    return {
      name: increment[1],
      op,
      expression: '1',
      code: `${increment[1]} ${op} 1`,
    };
  }

  const assignment = value.match(/^([A-Za-z_]\w*)\s*(=|\+=|-=|\*=|\/=|%=)\s*(.+)$/);
  if (!assignment) return null;
  return {
    name: assignment[1],
    op: assignment[2],
    expression: assignment[3].trim(),
    code: `${assignment[1]} ${assignment[2]} ${assignment[3].trim()}`,
  };
}

function initialLines(raw: string): { assignments: Assignment[]; errors: string[] } {
  const assignments: Assignment[] = [];
  const errors: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) continue;
    const assignment = normaliseAssignment(trimmed);
    if (!assignment || assignment.op !== '=') {
      errors.push(`“${trimmed}” is not a valid initial value. Use name = value.`);
      continue;
    }
    assignments.push(assignment);
  }
  return { assignments, errors };
}

function usedNames(parts: string[]): Set<string> {
  const names = new Set<string>();
  for (const part of parts) {
    for (const match of part.matchAll(/\b([A-Za-z_]\w*)\b/g)) {
      names.add(match[1]);
    }
  }
  return names;
}

function chooseLoopVariable(used: Set<string>): string {
  for (const candidate of ['k', 'pass', 'turn', 'rep']) {
    if (!used.has(candidate)) return candidate;
  }
  let index = 1;
  while (used.has(`loop${index}`)) index += 1;
  return `loop${index}`;
}

function displayValue(value: CellValue): string {
  if (value === null) return 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(displayValue).join(', ')}]`;
  return String(value);
}

/**
 * Turn a teacher's formula + increment into a complete, runnable pseudocode
 * program, then execute it to produce the details shown in the studio.
 */
export function buildFormula(input: FormulaInput): FormulaResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const formula = normaliseAssignment(input.formula);
  const increment = normaliseAssignment(input.increment);
  const initial = initialLines(input.initial);

  errors.push(...initial.errors);
  if (!formula) {
    errors.push('Write the formula as an assignment, for example: total = total + i.');
  }
  if (!increment) {
    errors.push('Write the increment as an assignment, for example: i = i + 1 (or i++).');
  }

  const target = formula?.name ?? '';
  const output = (input.output.trim() || target).replace(/;+$/, '').trim();
  const repeat = Number.isFinite(input.repeat) ? Math.floor(input.repeat) : 0;
  const condition = input.condition.trim();

  if (input.loopMode === 'repeat' && (repeat < 1 || repeat > 1000)) {
    errors.push('Repeat count must be between 1 and 1000.');
  }
  if (input.loopMode === 'while' && !condition) {
    errors.push('A while loop needs a condition, for example: i <= 5.');
  }
  if (!output) {
    errors.push('Add a value to print, for example: total.');
  }

  if (errors.length > 0) {
    return {
      ok: false,
      code: '',
      target,
      output,
      errors,
      warnings,
      explanation: [],
      loop: {
        mode: input.loopMode,
        label: input.loopMode === 'repeat' ? `repeat ${repeat} times` : `while ${condition}`,
        iterations: null,
      },
      variables: [],
      execution: { output: [], steps: 0, error: null },
      complexity: '—',
      summary: 'Fix the highlighted fields to generate a program.',
    };
  }

  const safeFormula = formula as Assignment;
  const safeIncrement = increment as Assignment;
  const used = usedNames([
    ...initial.assignments.map((entry) => entry.code),
    safeFormula.code,
    safeIncrement.code,
    condition,
    output,
  ]);
  const loopVariable = chooseLoopVariable(used);

  const body = [
    `  ${safeFormula.code}`,
    `  ${safeIncrement.code}`,
  ];
  const lines = ['START'];
  for (const assignment of initial.assignments) lines.push(assignment.code);

  if (input.loopMode === 'repeat') {
    lines.push(`FOR ${loopVariable} = 1 TO ${repeat}`);
    lines.push(...body);
    lines.push('ENDFOR');
  } else {
    lines.push(`WHILE ${condition} DO`);
    lines.push(...body);
    lines.push('ENDWHILE');
  }

  lines.push(`PRINT ${output}`, 'STOP');
  const code = `${lines.join('\n')}\n`;

  const parsed = parse(code, 'pseudocode');
  const parseErrors = parsed.diagnostics.filter((entry) => entry.severity === 'error');
  if (parseErrors.length > 0) {
    errors.push(...parseErrors.map((entry) => `Line ${entry.line}: ${entry.message}`));
    return {
      ok: false,
      code,
      target,
      output,
      errors,
      warnings,
      explanation: [],
      loop: {
        mode: input.loopMode,
        label: input.loopMode === 'repeat' ? `repeat ${repeat} times` : `while ${condition}`,
        iterations: null,
      },
      variables: [],
      execution: { output: [], steps: 0, error: null },
      complexity: '—',
      summary: 'The generated program has a syntax problem. Check the formula and condition.',
    };
  }

  if (input.loopMode === 'while') {
    const conditionNames = usedNames([condition]);
    const changingNames = usedNames([safeFormula.code, safeIncrement.code]);
    const advances = [...conditionNames].some((name) => changingNames.has(name));
    if (!advances) {
      warnings.push('The formula and increment do not change any variable in the condition; this loop may never stop.');
      return {
        ok: false,
        code,
        target,
        output,
        errors: [],
        warnings,
        explanation: [
          'The program was generated, but the loop cannot advance.',
          'Add a formula or increment that changes a variable used by the condition.',
        ],
        loop: {
          mode: input.loopMode,
          label: `while ${condition}`,
          iterations: null,
        },
        variables: [],
        execution: { output: [], steps: 0, error: 'The loop condition never changes.' },
        complexity: '—',
        summary: 'The loop would never stop because the condition never changes.',
      };
    }
  }

  const execution = runProgram(parsed.program, { maxSteps: 20000 });
  if (execution.error) {
    errors.push(execution.error);
  }

  const loopSteps = execution.steps.filter((step) => step.kind === 'loop').length;
  const iterations =
    input.loopMode === 'repeat'
      ? repeat
      : execution.ok
        ? Math.max(0, loopSteps - 1)
        : null;

  const variables = Object.entries(execution.variables)
    .filter(([name]) => name !== loopVariable && !name.startsWith('__'))
    .map(([name, value]) => ({ name, value: displayValue(value) }));

  const explanation: string[] = [];
  if (initial.assignments.length > 0) {
    explanation.push(`Start with ${initial.assignments.map((entry) => `\`${entry.code}\``).join(', ')}.`);
  } else {
    explanation.push('No starting values were provided, so the program may fail at runtime.');
  }
  explanation.push(
    input.loopMode === 'repeat'
      ? `Repeat ${repeat} time${repeat === 1 ? '' : 's'}.`
      : `Keep going while \`${condition}\` is true.`,
  );
  explanation.push(`Each pass applies \`${safeFormula.code}\`, then \`${safeIncrement.code}\`.`);
  explanation.push(`Then print \`${output}\`.`);
  if (execution.ok && execution.output.length > 0) {
    explanation.push(`Result: ${execution.output.join(' / ')}.`);
  }

  if (input.loopMode === 'while') {
    const conditionNames = usedNames([condition]);
    const incrementNames = usedNames([safeIncrement.code]);
    const changesCondition = [...conditionNames].some((name) => incrementNames.has(name));
    if (!changesCondition) {
      warnings.push('The increment does not change any variable in the condition; this loop may never stop.');
    }
  }

  const ok = execution.ok;
  const summary = ok
    ? `${input.loopMode === 'repeat' ? `Repeats ${repeat} time${repeat === 1 ? '' : 's'}` : `Loop while ${condition}`}: ${safeFormula.code}; then ${safeIncrement.code}. Prints ${output}.`
    : 'The program was generated but could not finish. Check the starting values and loop condition.';

  return {
    ok,
    code,
    target,
    output,
    errors,
    warnings,
    explanation,
    loop: {
      mode: input.loopMode,
      label: input.loopMode === 'repeat' ? `repeat ${repeat} times` : `while ${condition}`,
      iterations,
    },
    variables,
    execution: {
      output: execution.output,
      steps: execution.stepsExecuted,
      error: execution.error,
    },
    complexity:
      input.loopMode === 'repeat'
        ? `O(${repeat}) time · O(1) space`
        : 'O(iterations) time · O(1) space',
    summary,
  };
}



