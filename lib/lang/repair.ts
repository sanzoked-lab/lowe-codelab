import type { Diagnostic, Expr, Language, Program, Statement } from './ast';
import { parseC } from './parse-c';
import { parsePython } from './parse-python';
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
  language: Language;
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
function normalizeIncrementLines(lines: string[]): WorkLine[] {
  const out: WorkLine[] = [];
  const forStack: string[] = [];
  for (const raw of lines) {
    const { code, comment } = splitComment(raw);
    const trimmed = code.trim();
    let handled = false;

    const printPostfix = trimmed.match(/^(PRINT|OUTPUT|DISPLAY|WRITE)\s+([A-Za-z_]\w*)\s*(\+\+|--)$/i);
    const printPrefix = trimmed.match(/^(PRINT|OUTPUT|DISPLAY|WRITE)\s+(\+\+|--)\s*([A-Za-z_]\w*)$/i);
    const standalone = trimmed.match(/^([A-Za-z_]\w*)\s*(\+\+|--)$/);

    if (printPostfix) {
      const [, keyword, variable, op] = printPostfix;
      const inside = forStack.includes(variable);
      if (inside) {
        out.push({
          text: `${keyword} ${variable}${comment ? ` ${comment}` : ''}`,
          meta: [
            {
              kind: 'corrected',
              message: `Removed ${variable}${op} because the FOR loop already increments ${variable}.`,
              detail: `Pseudocode does not support ${op}. The FOR loop already advances ${variable}, so I removed the extra increment; keeping it would skip values.`,
            },
          ],
        });
      } else {
        out.push({
          text: `${keyword} ${variable}${comment ? ` ${comment}` : ''}`,
          meta: [
            {
              kind: 'corrected',
              message: `Replaced ${variable}${op} with a print followed by an increment.`,
              detail: `Pseudocode does not support ${op}. Next time write ${keyword} ${variable}, then ${variable} = ${variable} ${op === '++' ? '+' : '-'} 1.`,
            },
          ],
        });
        out.push({
          text: `${variable} = ${variable} ${op === '++' ? '+' : '-'} 1`,
          meta: [],
        });
      }
      handled = true;
    } else if (printPrefix) {
      const [, keyword, op, variable] = printPrefix;
      const inside = forStack.includes(variable);
      if (inside) {
        out.push({
          text: `${keyword} ${variable}${comment ? ` ${comment}` : ''}`,
          meta: [
            {
              kind: 'corrected',
              message: `Removed ${op}${variable} because the FOR loop already increments ${variable}.`,
              detail: `Pseudocode does not support ${op}. The FOR loop already advances ${variable}, so the extra increment would skip values.`,
            },
          ],
        });
      } else {
        out.push({
          text: `${variable} = ${variable} ${op === '++' ? '+' : '-'} 1`,
          meta: [
            {
              kind: 'corrected',
              message: `Moved ${op}${variable} before the print.`,
              detail: `Pseudocode does not support ${op}. I changed it to ${variable} = ${variable} ${op === '++' ? '+' : '-'} 1 before the print.`,
            },
          ],
        });
        out.push({
          text: `${keyword} ${variable}${comment ? ` ${comment}` : ''}`,
          meta: [],
        });
      }
      handled = true;
    } else if (standalone) {
      const [, variable, op] = standalone;
      const inside = forStack.includes(variable);
      if (inside) {
        out.push({
          text: '',
          meta: [],
        });
      } else {
        out.push({
          text: `${variable} = ${variable} ${op === '++' ? '+' : '-'} 1`,
          meta: [
            {
              kind: 'corrected',
              message: `Replaced ${variable}${op} with an assignment.`,
              detail: `Pseudocode does not support ${op}. Next time write ${variable} = ${variable} ${op === '++' ? '+' : '-'} 1.`,
            },
          ],
        });
      }
      handled = true;
    }

    if (!handled) out.push({ text: raw, meta: [] });

    if (/^FOR\s+([A-Za-z_]\w*)\s*(?:=|FROM)/i.test(trimmed)) {
      forStack.push(trimmed.match(/^FOR\s+([A-Za-z_]\w*)/i)?.[1] ?? '');
    } else if (/^(ENDFOR|NEXT)\b/i.test(trimmed)) {
      forStack.pop();
    }
  }
  return out;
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
      language: 'pseudocode',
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

  const work: WorkLine[] = normalizeIncrementLines(inputLines);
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
      language: 'pseudocode',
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
    language: 'pseudocode',
    ok: finalErrors === 0,
    changed: finalCode !== original,
    original,
    code: finalCode,
    edits,
    diagnostics: finalParsed.diagnostics,
    originalDiagnostics: originalParsed.diagnostics,
  };
}




/* ------------------------------------------------------------------ */
/* Python / C / C++ repair                                             */
/* ------------------------------------------------------------------ */

function splitLanguageComment(line: string, mode: 'python' | 'c'): { code: string; comment: string } {
  let quote: string | null = null;
  let escaped = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (mode === 'python' && char === '#') {
      return { code: line.slice(0, index), comment: line.slice(index) };
    }
    if (mode === 'c' && char === '/' && line[index + 1] === '/') {
      return { code: line.slice(0, index), comment: line.slice(index) };
    }
    if (mode === 'c' && char === '/' && line[index + 1] === '*') {
      return { code: line.slice(0, index), comment: line.slice(index) };
    }
  }
  return { code: line, comment: '' };
}

function hasTopLevelColon(code: string): boolean {
  let quote: string | null = null;
  let escaped = false;
  let depth = 0;
  for (let index = 0; index < code.length; index += 1) {
    const char = code[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[' || char === '{') depth += 1;
    else if (char === ')' || char === ']' || char === '}') depth -= 1;
    else if (char === ':' && depth === 0) return true;
  }
  return false;
}

const PYTHON_KEYWORDS = new Set([
  'False',
  'None',
  'True',
  'and',
  'as',
  'assert',
  'async',
  'await',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'nonlocal',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'try',
  'while',
  'with',
  'yield',
]);
const PYTHON_BLOCK = /^(if|elif|else|for|while|def|class|try|except|finally|with|match|case)\b/;

function fixPythonLine(line: string, meta: RepairMeta[]): string {
  const { code, comment } = splitLanguageComment(line, 'python');
  if (!code.trim()) return line;
  const fixed = fixDelimiters(code);
  meta.push(...fixed.fixes);
  let text = fixed.code;
  const trimmed = text.trim();
  if (PYTHON_BLOCK.test(trimmed) && !hasTopLevelColon(trimmed)) {
    text = `${text.replace(/\s+$/, '')}:`;
    meta.push({
      kind: 'corrected',
      message: 'Added the missing colon.',
      detail: 'A Python block starts with a colon. Next time end if/for/while/def headers with :.',
    });
  }
  const codePart = splitLanguageComment(text, 'python').code.trim();
  const first = codePart.match(/^([A-Za-z_]\w*)/)?.[1] ?? '';
  const isAssignment =
    /^[A-Za-z_]\w*\s*(?:\[[^\]]*\])?\s*(?:=|\+=|-=|\*=|%=|:=)/.test(codePart) ||
    codePart.includes('/=') ||
    codePart.includes('//=') ||
    /^[A-Za-z_]\w*\s*,\s*[A-Za-z_]\w*\s*=/.test(codePart);
  const isCall = /^[A-Za-z_]\w*\s*\(/.test(codePart);
  const looksLikeValue =
    /^[A-Za-z_]\w*(?:\s*\[[^\]]*\])?$/.test(codePart) ||
    /^[A-Za-z_]\w*(?:\s*[+\-*/%])+\s*[^=]+$/.test(codePart) ||
    /^["'\d(]/.test(codePart);
  if (
    codePart &&
    !isAssignment &&
    !isCall &&
    !PYTHON_KEYWORDS.has(first) &&
    !codePart.startsWith('@') &&
    looksLikeValue
  ) {
    text = `print(${codePart})${comment ? ' ' : ''}`;
  }
  return `${text}${comment}`;
}

function repairPython(source: string): RepairResult {
  const original = source.replace(/\r\n/g, '\n');
  const originalParsed = parsePython(original);
  const originalErrors = originalParsed.diagnostics.filter((entry) => entry.severity === 'error').length;
  if (!original.trim()) {
    return {
      language: 'python',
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
  const work: WorkLine[] = inputLines.map((text) => ({ text, meta: [] }));
  for (const line of work) {
    line.text = fixPythonLine(line.text, line.meta);
  }

  const hasIndentedCode = inputLines.some(
    (line) => line.trim().length > 0 && !line.trim().startsWith('#') && /^\s+/.test(line),
  );

  let out = work;
  if (!hasIndentedCode) {
    const rebuilt: WorkLine[] = [];
    let level = 0;
    for (const line of work) {
      const { code, comment } = splitLanguageComment(line.text, 'python');
      const trimmedCode = code.trim();
      if (!trimmedCode) {
        rebuilt.push(line);
        continue;
      }
      if (/^(elif|else|except|finally|case)\b/.test(trimmedCode)) level = Math.max(0, level - 1);
      const indent = '    '.repeat(level);
      const changedIndent = line.text !== `${indent}${trimmedCode}${comment ? (comment.startsWith('#') ? ' ' : '') : ''}${comment}`;
      const meta = [...line.meta];
      if (level > 0 || changedIndent) {
        meta.push({
          kind: 'corrected',
          message: 'Indented this line into its block.',
          detail: 'Python uses indentation for blocks. I placed this line inside its header; keep four spaces per level next time.',
        });
      }
      const rebuiltLine: WorkLine = {
        text: `${indent}${trimmedCode}${comment ? ' ' : ''}${comment}`,
        meta,
      };
      rebuilt.push(rebuiltLine);
      const opens = PYTHON_BLOCK.test(trimmedCode) && hasTopLevelColon(trimmedCode);
      if (opens) level += 1;
    }
    out = [];
    for (let index = 0; index < rebuilt.length; index += 1) {
      const line = rebuilt[index];
      out.push(line);
      const { code } = splitLanguageComment(line.text, 'python');
      const trimmed = code.trim();
      if (!(PYTHON_BLOCK.test(trimmed) && hasTopLevelColon(trimmed))) continue;
      const indent = line.text.match(/^ */)?.[0].length ?? 0;
      let next = index + 1;
      while (next < rebuilt.length && !rebuilt[next].text.trim()) next += 1;
      const nextIndent = next < rebuilt.length ? rebuilt[next].text.match(/^ */)?.[0].length ?? 0 : -1;
      if (nextIndent <= indent) {
        out.push({
          text: `${' '.repeat(indent + 4)}pass`,
          meta: [
            {
              kind: 'corrected',
              message: 'Added pass to an empty block.',
              detail: 'Python blocks cannot be empty. I added pass so the block is valid; replace it with real work when ready.',
            },
          ],
        });
      }
    }
  }

  let provisional = out.map((line) => line.text).join('\n');
  let parsed = parsePython(provisional);
  if (parsed.diagnostics.filter((entry) => entry.severity === 'error').length === 0) {
    const missing = missingVariables(parsed.program);
    if (missing.length > 0) {
      const defaults: WorkLine[] = missing.map((name) => ({
        text: `${name} = 0`,
        meta: [
          {
            kind: 'initialized',
            message: `Set ${name} = 0 because it had no value yet.`,
            detail: `${name} was used before it had a value. I set ${name} = 0 so it can run; if it should come from the user, use input() or assign it first.`,
          },
        ],
      }));
      out = [...defaults, ...out];
    }
  }

  const finalCode = out.map((line) => line.text).join('\n');
  const finalParsed = parsePython(finalCode);
  const finalErrors = finalParsed.diagnostics.filter((entry) => entry.severity === 'error').length;
  if (finalErrors > originalErrors) {
    return {
      language: 'python',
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
    language: 'python',
    ok: finalErrors === 0,
    changed: finalCode !== original,
    original,
    code: finalCode,
    edits,
    diagnostics: finalParsed.diagnostics,
    originalDiagnostics: originalParsed.diagnostics,
  };
}

function countBraces(code: string): number {
  let opens = 0;
  let closes = 0;
  let quote: string | null = null;
  let escaped = false;
  for (let index = 0; index < code.length; index += 1) {
    const char = code[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === '{') opens += 1;
    else if (char === '}') closes += 1;
  }
  return opens - closes;
}

function addMissingInclude(lines: WorkLine[], language: 'c' | 'cpp', source: string): void {
  const includes = lines.map((line) => line.text).join('\n');
  const needed: Array<{ name: string; detail: string }> = [];
  if (language === 'c') {
    if (/\b(printf|scanf|puts|getchar|putchar|fgets)\b/.test(source) && !includes.includes('<stdio.h>')) {
      needed.push({ name: '#include <stdio.h>', detail: 'printf/scanf need stdio.h.' });
    }
    if (/\b(malloc|free|exit|atoi)\b/.test(source) && !includes.includes('<stdlib.h>')) {
      needed.push({ name: '#include <stdlib.h>', detail: 'malloc/free/exit need stdlib.h.' });
    }
    if (/\b(strlen|strcpy|strcmp|strncpy)\b/.test(source) && !includes.includes('<string.h>')) {
      needed.push({ name: '#include <string.h>', detail: 'C string functions need string.h.' });
    }
  } else {
    if (/\b(cout|cin|cerr|endl)\b/.test(source) && !includes.includes('<iostream>')) {
      needed.push({ name: '#include <iostream>', detail: 'cin/cout need iostream.' });
    }
    if (/\b(printf|scanf)\b/.test(source) && !includes.includes('<cstdio>') && !includes.includes('<stdio.h>')) {
      needed.push({ name: '#include <cstdio>', detail: 'printf/scanf need cstdio.' });
    }
    if (/\bstring\b/.test(source) && !includes.includes('<string>')) {
      needed.push({ name: '#include <string>', detail: 'std::string needs the string header.' });
    }
  }
  if (needed.length === 0) return;
  const additions: WorkLine[] = needed.map((entry) => ({
    text: entry.name,
    meta: [
      {
        kind: 'completed',
        message: `Added ${entry.name.replace('#include ', '')}.`,
        detail: `I added the header because ${entry.detail}`,
      },
    ],
  }));
  lines.unshift(...additions);
}

function repairC(source: string, language: 'c' | 'cpp'): RepairResult {
  const original = source.replace(/\r\n/g, '\n');
  const originalParsed = parseC(original, language);
  const originalErrors = originalParsed.diagnostics.filter((entry) => entry.severity === 'error').length;
  if (!original.trim()) {
    return {
      language,
      ok: originalErrors === 0,
      changed: false,
      original,
      code: original,
      edits: [],
      diagnostics: originalParsed.diagnostics,
      originalDiagnostics: originalParsed.diagnostics,
    };
  }
  if (originalErrors === 0) {
    return {
      language,
      ok: true,
      changed: false,
      original,
      code: original,
      edits: [],
      diagnostics: originalParsed.diagnostics,
      originalDiagnostics: originalParsed.diagnostics,
    };
  }

  let work: WorkLine[] = original.split('\n').map((text) => ({ text, meta: [] }));
  const hasMain = /\bmain\s*\(/.test(original);
  const hasFunction = work.some(
    (line) =>
      /^\s*(?:int|void|double|float|char|long|short|unsigned|signed|bool|std::\w+)\s+\w+\s*\([^;]*\)\s*\{/.test(line.text) &&
      !/\bmain\s*\(/.test(line.text),
  );

  if (language === 'cpp') {
    for (const line of work) {
      const next = line.text.replace(/(?<!::)\b(cout|cin|cerr|endl)\b/g, 'std::$1');
      if (next !== line.text) {
        line.text = next;
        line.meta.push({
          kind: 'corrected',
          message: 'Added std:: for the C++ stream.',
          detail: 'C++ streams live in std. Write std::cout or std::cin inside main.',
        });
      }
    }
  }

  addMissingInclude(work, language, original);

  if (!hasMain) {
    if (hasFunction) {
      work.push({
        text: language === 'cpp' ? 'int main() {' : 'int main(void) {',
        meta: [
          {
            kind: 'completed',
            message: 'Added a main entry point.',
            detail: 'C/C++ programs need main. I added an entry point; call your helper functions from it.',
          },
        ],
      });
      work.push({ text: '  return 0;', meta: [] });
      work.push({ text: '}', meta: [] });
    } else {
      const includes = work.filter((line) => line.text.trim().startsWith('#include'));
      const body = work.filter((line) => !line.text.trim().startsWith('#include'));
      const wrapperHeader = language === 'cpp' ? 'int main() {' : 'int main(void) {';
      work = [
        ...includes,
        {
          text: wrapperHeader,
          meta: [
            {
              kind: 'completed',
              message: 'Added a main function.',
              detail: 'C/C++ programs start at main. I wrapped your statements in one so they can run.',
            },
          ],
        },
        ...body,
        {
          text: '  return 0;',
          meta: [
            {
              kind: 'completed',
              message: 'Added return 0 to end main.',
              detail: 'main should return 0 when it finishes successfully. Add return 0; at the end next time.',
            },
          ],
        },
        { text: '}', meta: [] },
      ];
    }
  }

  for (let index = 0; index < work.length; index += 1) {
    const parts = splitLanguageComment(work[index].text, 'c');
    if (!parts.code.trim()) continue;
    const fixed = fixDelimiters(parts.code);
    work[index].text = `${fixed.code}${parts.comment}`;
    work[index].meta.push(...fixed.fixes);
  }

  const bodyLines = work;
  for (let index = 0; index < bodyLines.length; index += 1) {
    const parts = splitLanguageComment(bodyLines[index].text, 'c');
    const code = parts.code.trim();
    if (!code) continue;
    let next = index + 1;
    while (next < bodyLines.length && !splitLanguageComment(bodyLines[next].text, 'c').code.trim()) next += 1;
    const nextCode = next < bodyLines.length ? splitLanguageComment(bodyLines[next].text, 'c').code.trim() : '';
    const control = /^(if|for|while|switch|else)\b/.test(code);
    const endsBlockOpener = code.endsWith(')') && control;
    const skip =
      code.startsWith('#') ||
      code.startsWith('//') ||
      code.startsWith('/*') ||
      code.startsWith('*') ||
      /^(else|do)\\b/.test(code) ||
      code.endsWith(';') ||
      code.endsWith('{') ||
      code.endsWith('}') ||
      code.endsWith(':') ||
      code.endsWith(',') ||
      code.endsWith('\\') ||
      endsBlockOpener ||
      (code.endsWith(')') && nextCode.startsWith('{')) ||
      /^(case|default)\b/.test(code);
    if (!skip) {
      bodyLines[index].text = `${bodyLines[index].text.replace(/\s+$/, '')};`;
      bodyLines[index].meta.push({
        kind: 'corrected',
        message: 'Added the missing semicolon.',
        detail: 'C/C++ statements end with ;. Add one at the end of every declaration, assignment and function call.',
      });
    }
  }

  let balance = bodyLines.reduce((sum, line) => sum + countBraces(splitLanguageComment(line.text, 'c').code), 0);
  while (balance > 0) {
    bodyLines.push({
      text: '}',
      meta: [
        {
          kind: 'completed',
          message: 'Added a closing brace.',
          detail: 'A block was left open. Every { needs a matching } on its own line.',
        },
      ],
    });
    balance -= 1;
  }

  const formatted: WorkLine[] = [];
  let depth = 0;
  for (const line of bodyLines) {
    const parts = splitLanguageComment(line.text, 'c');
    const code = parts.code.trim();
    if (!code) {
      formatted.push({ text: '', meta: [] });
      continue;
    }
    if (code.startsWith('#')) {
      formatted.push({ text: code, meta: line.meta });
      continue;
    }
    if (code.startsWith('}')) depth = Math.max(0, depth - 1);
    const indent = '  '.repeat(depth);
    const newText = `${indent}${code}${parts.comment ? ` ${parts.comment}` : ''}`;
    const meta = [...line.meta];
    if (newText !== line.text && line.text.trim() !== code) {
      meta.push({
        kind: 'corrected',
        message: 'Reformatted the indentation.',
        detail: 'I aligned this line with its block. Two spaces per brace level is easy to read.',
      });
    }
    formatted.push({ text: newText, meta });
    const net = countBraces(parts.code);
    if (net > 0) depth += net;
    else if (net < 0) depth = Math.max(0, depth + net);
  }

  const finalCode = formatted.map((line) => line.text).join('\n');
  const finalParsed = parseC(finalCode, language);
  const finalErrors = finalParsed.diagnostics.filter((entry) => entry.severity === 'error').length;
  if (finalErrors > originalErrors) {
    return {
      language,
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
  formatted.forEach((line, index) => {
    const meta = joinMeta(line.meta);
    if (meta) edits.push({ line: index + 1, ...meta });
  });
  return {
    language,
    ok: finalErrors === 0,
    changed: finalCode !== original,
    original,
    code: finalCode,
    edits,
    diagnostics: finalParsed.diagnostics,
    originalDiagnostics: originalParsed.diagnostics,
  };
}

/** Repair any of the supported languages. */
export function repairProgram(source: string, language: Language): RepairResult {
  if (language === 'python') return repairPython(source);
  if (language === 'c' || language === 'cpp') return repairC(source, language);
  return repairPseudocode(source);
}


