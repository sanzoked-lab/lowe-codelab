import type { Diagnostic, Expr, Program, Statement } from './ast';
import { parsePseudocode } from './parse-pseudocode';

export type RepairKind = 'completed' | 'corrected' | 'initialized';

export interface RepairEdit {
  /** 1-based line in the repaired program. */
  line: number;
  kind: RepairKind;
  /** Short note for teachers. */
  message: string;
  /** Slightly more explicit note for students. */
  detail: string;
}

export interface RepairResult {
  ok: boolean;
  changed: boolean;
  original: string;
  code: string;
  edits: RepairEdit[];
  diagnostics: Diagnostic[];
  originalDiagnostics: Diagnostic[];
}

interface RepairMeta {
  kind: RepairKind;
  message: string;
  detail: string;
}

interface WorkLine {
  text: string;
  meta: RepairMeta[];
}

type BlockKind = 'IF' | 'WHILE' | 'FOR' | 'FUNCTION';

const CLOSERS: Record<BlockKind, { text: string; message: string; detail: string }> = {
  IF: {
    text: 'ENDIF',
    message: 'Added ENDIF to close the IF.',
    detail: 'This IF had no ENDIF. Every IF needs its own ENDIF after its branches. Next time, add ENDIF on its own line.',
  },
  WHILE: {
    text: 'ENDWHILE',
    message: 'Added ENDWHILE to close the loop.',
    detail: 'This WHILE had no ENDWHILE. Close every WHILE with ENDWHILE on its own line.',
  },
  FOR: {
    text: 'ENDFOR',
    message: 'Added ENDFOR to close the FOR loop.',
    detail: 'This FOR loop had no ENDFOR. Close it with ENDFOR on its own line.',
  },
  FUNCTION: {
    text: 'ENDFUNCTION',
    message: 'Added ENDFUNCTION to close the function.',
    detail: 'This FUNCTION had no ENDFUNCTION. Close it with ENDFUNCTION on its own line.',
  },
};

const START_META: RepairMeta = {
  kind: 'completed',
  message: 'Added START at the top.',
  detail: 'I added START so the program has a clear entry point. Next time, begin pseudocode with START.',
};

const STOP_META: RepairMeta = {
  kind: 'completed',
  message: 'Added STOP at the end.',
  detail: 'I added STOP so the program finishes cleanly. Next time, put STOP on the last line.',
};

/** Split a line into code and comment without treating # inside a string as a comment. */
function splitComment(line: string): { code: string; comment: string } {
  let inString = false;
  let escaped = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '#') {
      return { code: line.slice(0, index), comment: line.slice(index) };
    }
    if (char === '/' && line[index + 1] === '/') {
      return { code: line.slice(0, index), comment: line.slice(index) };
    }
    if (char === "'") {
      return { code: line.slice(0, index), comment: line.slice(index) };
    }
  }
  return { code: line, comment: '' };
}

/** Close missing `)`/`]` and an unclosed string. Returns the fixes in readable form. */
function fixDelimiters(code: string): { code: string; fixes: RepairMeta[] } {
  const fixes: RepairMeta[] = [];
  const open: string[] = [];
  let inString = false;
  let escaped = false;
  for (let index = 0; index < code.length; index += 1) {
    const char = code[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '(' || char === '[') open.push(char);
    else if (char === ')') {
      const at = open.lastIndexOf('(');
      if (at >= 0) open.splice(at, 1);
    } else if (char === ']') {
      const at = open.lastIndexOf('[');
      if (at >= 0) open.splice(at, 1);
    }
  }

  let fixed = code;
  if (inString) {
    fixed += '"';
    fixes.push({
      kind: 'corrected',
      message: 'Closed a missing quote.',
      detail: 'A string was left open. Close every text value with a closing quote on the same line.',
    });
  }
  if (open.length > 0) {
    const closers = open
      .slice()
      .reverse()
      .map((char) => (char === '(' ? ')' : ']'))
      .join('');
    fixed += closers;
    fixes.push({
      kind: 'corrected',
      message: `Closed a missing ${closers}.`,
      detail: 'A bracket was left open on this line. Balance every ( with ) and every [ with ] before the line ends.',
    });
  }
  return { code: fixed, fixes };
}

function startsWithWord(code: string, word: string): boolean {
  return new RegExp(`^${word}\\b`, 'i').test(code.trim());
}

function hasWord(code: string, word: string): boolean {
  return new RegExp(`\\b${word}\\b`, 'i').test(code);
}

function keywordKind(code: string): string {
  const trimmed = code.trim();
  if (/^END\s+IF$/i.test(trimmed)) return 'ENDIF';
  if (/^END\s+WHILE$/i.test(trimmed)) return 'ENDWHILE';
  if (/^END\s+FOR$/i.test(trimmed)) return 'ENDFOR';
  if (/^END\s+FUNCTION$/i.test(trimmed)) return 'ENDFUNCTION';
  const match = trimmed.match(/^([A-Za-z_]\w*)/);
  return (match?.[1] ?? '').toUpperCase();
}

/** Fix language tokens and infer a PRINT for a bare expression. */
function fixStatementText(line: string): { text: string; meta: RepairMeta[] } {
  const { code, comment } = splitComment(line);
  if (!code.trim()) return { text: line, meta: [] };

  let fixed = fixDelimiters(code);
  const meta = [...fixed.fixes];
  let text = fixed.code;
  const trimmed = text.trim();
  const kind = keywordKind(trimmed);
  const isBranchIf = /^(ELSE\s+IF|ELSEIF|ELIF)\b/i.test(trimmed);

  if ((kind === 'IF' && !isBranchIf) || isBranchIf) {
    if (!hasWord(text, 'THEN')) {
      text = `${text.replace(/\s+$/, '')} THEN`;
      meta.push({
        kind: 'corrected',
        message: 'Added THEN after the condition.',
        detail: 'An IF condition needs THEN before its body. Next time write: IF score >= 50 THEN.',
      });
    }
  } else if (kind === 'WHILE' || kind === 'FOR') {
    if (!hasWord(text, 'DO')) {
      text = `${text.replace(/\s+$/, '')} DO`;
      meta.push({
        kind: 'corrected',
        message: `Added DO to the ${kind} loop.`,
        detail: `A ${kind} loop needs DO before its body. Next time write: ${kind} ... DO.`,
      });
    }
  } else if (
    kind !== '' &&
    ![
      'START',
      'STOP',
      'BEGIN',
      'END',
      'ELSE',
      'ENDIF',
      'ENDWHILE',
      'ENDFOR',
      'END FUNCTION',
      'ENDFUNCTION',
      'NEXT',
      'PRINT',
      'OUTPUT',
      'DISPLAY',
      'WRITE',
      'INPUT',
      'READ',
      'GET',
      'DECLARE',
      'SET',
      'RETURN',
      'BREAK',
      'CONTINUE',
      'FUNCTION',
      'THEN',
      'DO',
    ].includes(kind) &&
    !/^[A-Za-z_]\w*\s*(?:\[[^\]]*\])?\s*(=|\+=|-=|\*=|%=)\s*(?!=)/.test(trimmed) &&
    !trimmed.includes('/=')
  ) {
    // A bare value or expression: make it visible instead of failing.
    text = `PRINT ${trimmed.replace(/;+$/, '')}`;
    meta.push({
      kind: 'corrected',
      message: 'Added PRINT to show this value.',
      detail: 'This line had a value but no instruction. I added PRINT so it appears in the output; next time use PRINT value.',
    });
  }

  return { text: `${text}${comment}`, meta };
}

function collectExpr(
  expr: Expr,
  defined: Set<string>,
  missing: Set<string>,
  arrays: Set<string>,
): void {
  switch (expr.kind) {
    case 'var':
      if (!defined.has(expr.name)) missing.add(expr.name);
      break;
    case 'binary':
      collectExpr(expr.left, defined, missing, arrays);
      collectExpr(expr.right, defined, missing, arrays);
      break;
    case 'unary':
      collectExpr(expr.operand, defined, missing, arrays);
      break;
    case 'call':
      for (const arg of expr.args) collectExpr(arg, defined, missing, arrays);
      break;
    case 'index':
      arrays.add(expr.name);
      collectExpr(expr.index, defined, missing, arrays);
      break;
    case 'array':
      for (const element of expr.elements) collectExpr(element, defined, missing, arrays);
      break;
    default:
      break;
  }
}

/**
 * Walk statements in execution order. A variable is "defined" only after the
 * statement that assigns it, so `total = total + i` correctly reports `total`.
 */
function collectStatements(
  statements: Statement[],
  missing: Set<string>,
  defined: Set<string>,
  arrays: Set<string>,
): void {
  for (const statement of statements) {
    switch (statement.kind) {
      case 'declare':
        if (statement.init) collectExpr(statement.init, defined, missing, arrays);
        if (statement.varType === 'array') arrays.add(statement.name);
        defined.add(statement.name);
        break;
      case 'assign':
        if (statement.target.kind === 'variable') {
          if (statement.op !== '=' && !defined.has(statement.target.name)) {
            missing.add(statement.target.name);
          }
          collectExpr(statement.value, defined, missing, arrays);
          defined.add(statement.target.name);
        } else {
          arrays.add(statement.target.name);
          collectExpr(statement.target.index, defined, missing, arrays);
          collectExpr(statement.value, defined, missing, arrays);
          defined.add(statement.target.name);
        }
        break;
      case 'input':
        defined.add(statement.name);
        break;
      case 'output':
        for (const value of statement.values) collectExpr(value, defined, missing, arrays);
        break;
      case 'if':
        for (const branch of statement.branches) {
          collectExpr(branch.condition, defined, missing, arrays);
          collectStatements(branch.body, missing, defined, arrays);
        }
        if (statement.elseBody) collectStatements(statement.elseBody, missing, defined, arrays);
        break;
      case 'while':
        collectExpr(statement.condition, defined, missing, arrays);
        collectStatements(statement.body, missing, defined, arrays);
        break;
      case 'forRange':
        collectExpr(statement.start, defined, missing, arrays);
        collectExpr(statement.end, defined, missing, arrays);
        if (statement.step) collectExpr(statement.step, defined, missing, arrays);
        defined.add(statement.variable);
        collectStatements(statement.body, missing, defined, arrays);
        break;
      case 'forC':
        if (statement.init) collectStatements([statement.init], missing, defined, arrays);
        if (statement.condition) collectExpr(statement.condition, defined, missing, arrays);
        if (statement.update) collectStatements([statement.update], missing, defined, arrays);
        collectStatements(statement.body, missing, defined, arrays);
        break;
      case 'return':
        if (statement.value) collectExpr(statement.value, defined, missing, arrays);
        break;
      case 'expr':
        collectExpr(statement.expr, defined, missing, arrays);
        break;
      default:
        break;
    }
  }
}

function missingVariables(program: Program): string[] {
  const missing = new Set<string>();
  const defined = new Set<string>();
  const arrays = new Set<string>();
  collectStatements(program.body, missing, defined, arrays);
  return [...missing]
    .filter((name) => !arrays.has(name))
    .filter((name) => !['TRUE', 'FALSE'].includes(name));
}
function joinMeta(meta: RepairMeta[]): RepairMeta | null {
  if (meta.length === 0) return null;
  const kinds = meta.map((entry) => entry.kind);
  const kind: RepairKind = kinds.includes('completed')
    ? 'completed'
    : kinds.includes('corrected')
      ? 'corrected'
      : 'initialized';
  return {
    kind,
    message: meta.map((entry) => entry.message).join(' '),
    detail: meta.map((entry) => entry.detail).join(' '),
  };
}

/**
 * Repair common handwritten-pseudocode mistakes and complete missing structure.
 * It tries to be conservative: a repair is applied only when it does not add
 * more parser errors than the original.
 */
export function repairPseudocode(source: string): RepairResult {
  const original = source.replace(/\r\n/g, '\n');
  const originalParsed = parsePseudocode(original);
  const originalErrors = originalParsed.diagnostics.filter((entry) => entry.severity === 'error').length;

  if (!original.trim()) {
    return {
      ok: originalErrors === 0,
      changed: false,
      original,
      code: original,
      edits: [],
      diagnostics: originalParsed.diagnostics,
      originalDiagnostics: originalParsed.diagnostics,
    };
  }

  const inputLines = original.split('\n');
  const hasStart = inputLines.some((line) => /^\s*(START|BEGIN)\b/i.test(line));
  const hasOuterBegin = inputLines.some((line) => /^\s*BEGIN\s*$/i.test(line));
  const hasOuterEnd = inputLines.some((line) => /^\s*END\s*$/i.test(line));
  const hasStop = inputLines.some((line) => /^\s*STOP\s*$/i.test(line));

  const work: WorkLine[] = inputLines.map((text) => ({ text, meta: [] }));
  if (!hasStart) {
    work.unshift({ text: 'START', meta: [START_META] });
  }

  const stack: Array<{ kind: BlockKind; line: WorkLine }> = [];
  const out: WorkLine[] = [];

  const pushCloser = (kind: BlockKind) => {
    const closer = CLOSERS[kind];
    out.push({
      text: closer.text,
      meta: [{ kind: 'completed', message: closer.message, detail: closer.detail }],
    });
  };

  for (const sourceLine of work) {
    const fixed = fixStatementText(sourceLine.text);
    const line: WorkLine = { text: fixed.text, meta: [...sourceLine.meta, ...fixed.meta] };
    const code = splitComment(line.text).code.trim();
    const kind = keywordKind(code);

    const terminatorFor: Record<string, BlockKind | null> = {
      ENDIF: 'IF',
      ENDWHILE: 'WHILE',
      ENDFOR: 'FOR',
      ENDFUNCTION: 'FUNCTION',
      END: null,
    };

    if (kind === 'ENDIF' || kind === 'ENDWHILE' || kind === 'ENDFOR' || kind === 'ENDFUNCTION' || kind === 'END' || kind === 'STOP') {
      const expected = terminatorFor[kind] ?? null;
      if (kind === 'STOP' || kind === 'END') {
        while (stack.length > 0) pushCloser(stack.pop()!.kind);
      } else {
        while (stack.length > 0 && stack[stack.length - 1].kind !== expected) {
          pushCloser(stack.pop()!.kind);
        }
        if (stack.length > 0 && stack[stack.length - 1].kind === expected) stack.pop();
      }
    }

    out.push(line);

    if (kind === 'IF' && !/^(ELSE\s+IF|ELSEIF|ELIF)\b/i.test(code)) {
      stack.push({ kind: 'IF', line });
    } else if (kind === 'WHILE') {
      stack.push({ kind: 'WHILE', line });
    } else if (kind === 'FOR') {
      stack.push({ kind: 'FOR', line });
    } else if (kind === 'FUNCTION') {
      stack.push({ kind: 'FUNCTION', line });
    } else if (kind === 'NEXT') {
      while (stack.length > 0 && stack[stack.length - 1].kind !== 'FOR') pushCloser(stack.pop()!.kind);
      if (stack.length > 0 && stack[stack.length - 1].kind === 'FOR') stack.pop();
    }
  }

  while (stack.length > 0) pushCloser(stack.pop()!.kind);
  if (!hasStop && !hasOuterEnd) {
    out.push({ text: 'STOP', meta: [STOP_META] });
  }

  // Initialize scalar variables that are used before they have a value.
  let provisional = out.map((line) => line.text).join('\n');
  let parsed = parsePseudocode(provisional);
  if (parsed.diagnostics.filter((entry) => entry.severity === 'error').length === 0) {
    const missing = missingVariables(parsed.program);
    if (missing.length > 0) {
      const first = out.findIndex((line) => /^\s*(START|BEGIN)\b/i.test(line.text));
      const insertAt = first >= 0 ? first + 1 : 0;
      const defaults: WorkLine[] = missing.map((name) => ({
        text: `${name} = 0`,
        meta: [
          {
            kind: 'initialized',
            message: `Set ${name} = 0 because it had no value yet.`,
            detail: `${name} was used before it had a value. I set ${name} = 0 so the program can run. If it should come from the learner, use INPUT ${name}; otherwise assign it first.`,
          },
        ],
      }));
      out.splice(insertAt, 0, ...defaults);
    }
  }

  const finalCode = out.map((line) => line.text).join('\n');
  const finalParsed = parsePseudocode(finalCode);
  const finalErrors = finalParsed.diagnostics.filter((entry) => entry.severity === 'error').length;

  // Refuse to make a program worse.
  if (finalErrors > originalErrors) {
    return {
      ok: originalErrors === 0,
      changed: false,
      original,
      code: original,
      edits: [],
      diagnostics: originalParsed.diagnostics,
      originalDiagnostics: originalParsed.diagnostics,
    };
  }

  const edits: RepairEdit[] = [];
  out.forEach((line, index) => {
    const meta = joinMeta(line.meta);
    if (meta) edits.push({ line: index + 1, ...meta });
  });

  return {
    ok: finalErrors === 0,
    changed: finalCode !== original,
    original,
    code: finalCode,
    edits,
    diagnostics: finalParsed.diagnostics,
    originalDiagnostics: originalParsed.diagnostics,
  };
}


