/**
 * Runtime contracts for the Lowe CodeLab safe interpreter.
 * The Logic Visualizer renders `TraceStep[]`; the Practice Lab grades
 * programs by inspecting `output` / `variables` / `error`.
 */

export type CellValue = number | string | boolean | CellValue[] | null;

export type StepKind =
  | 'statement'
  | 'declare'
  | 'assign'
  | 'input'
  | 'output'
  | 'condition'
  | 'loop'
  | 'call'
  | 'return'
  | 'error'
  | 'done';

export interface TraceStep {
  /** Zero-based position in the trace. */
  index: number;
  /** Source line this step belongs to (1-based). */
  line: number;
  kind: StepKind;
  /** Human readable description shown in the visualizer. */
  description: string;
  /** Snapshot of every live variable *after* the statement ran. */
  variables: Record<string, CellValue>;
  /** Complete program output up to and including this step. */
  output: string[];
  /** Function call stack, outermost first. */
  callStack: string[];
  /** Nesting depth of the statement (for indentation in the trace list). */
  depth: number;
}

export interface RunOptions {
  /** Values consumed by INPUT, in order. */
  inputs?: string[];
  /** Hard stop to protect the browser from infinite loops. */
  maxSteps?: number;
  /** Snapshot every statement (default) or only meaningful mutations. */
  capture?: 'all' | 'changes';
}

export interface RunResult {
  ok: boolean;
  output: string[];
  variables: Record<string, CellValue>;
  steps: TraceStep[];
  error: string | null;
  /** 1-based line of the failing statement, when known. */
  errorLine: number | null;
  stepsExecuted: number;
}

export interface TestCase {
  id: string;
  name: string;
  inputs: string[];
  /** Expected stdout, compared line-by-line after trimming trailing spaces. */
  expectedOutput: string[];
  /** Optional assertions on final variable values. */
  expectedVariables?: Record<string, string | number | boolean>;
  hidden?: boolean;
}

export interface TestOutcome {
  testId: string;
  name: string;
  passed: boolean;
  expected: string[];
  actual: string[];
  message: string;
}

export interface GradeResult {
  passed: boolean;
  /** 0–100. */
  score: number;
  outcomes: TestOutcome[];
}
