/**
 * Lowe CodeLab — local AI engine.
 *
 * Everything in this file is deterministic and runs offline: a line-by-line
 * explainer, a static reviewer, a Socratic tutor and a prompt-to-pseudocode
 * generator. No network, no AST dependency — the analyzers work directly on
 * source text so they can serve any buffer the editor happens to contain.
 *
 * The generated pseudocode follows the classroom dialect used by the seed
 * lessons: START/STOP, INPUT, PRINT, IF ... THEN / ELSE / ENDIF,
 * WHILE ... DO / ENDWHILE, FOR i = 1 TO n / ENDFOR, FUNCTION / ENDFUNCTION,
 * plain assignment and 0-based arrays.
 */

import type { Language } from '@/lib/lang/ast';
import type {
  CodeExplanation,
  CodeReview,
  FindingSeverity,
  GeneratedProgram,
  ReviewFinding,
  TutorContext,
  TutorReply,
} from './types';

/* ------------------------------------------------------------------ */
/* Source lines and comment stripping                                  */
/* ------------------------------------------------------------------ */

interface CodeLine {
  /** 1-based line number in the original source. */
  number: number;
  /** Original text, tabs intact. */
  raw: string;
  /** Comment-free text with trailing whitespace removed. */
  text: string;
  /** Indentation width with tabs counted as four spaces. */
  indent: number;
  /** Lower-cased trimmed text, handy for keyword checks. */
  lower: string;
}

function expandTabs(line: string): string {
  let out = '';
  for (const ch of line) out += ch === '\t' ? '    ' : ch;
  return out;
}

/** Remove line and block comments without touching quoted strings. */
function stripComments(source: string, language: Language): string[] {
  const lineMarkers = language === 'python' ? ['#'] : language === 'pseudocode' ? ['//', '#'] : ['//'];
  const allowBlockComments = language !== 'python';
  const out: string[] = [];
  let inBlock = false;
  for (const original of source.split(/\r?\n/)) {
    const line = expandTabs(original);
    let result = '';
    let quote: string | null = null;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      const pair = line.slice(i, i + 2);
      if (inBlock) {
        if (pair === '*/') {
          inBlock = false;
          i += 1;
        }
        continue;
      }
      if (quote) {
        result += ch;
        if (ch === '\\' && i + 1 < line.length) {
          result += line[i + 1];
          i += 1;
        } else if (ch === quote) {
          quote = null;
        }
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        result += ch;
        continue;
      }
      if (allowBlockComments && pair === '/*') {
        inBlock = true;
        i += 1;
        continue;
      }
      if (lineMarkers.some((marker) => line.startsWith(marker, i))) break;
      result += ch;
    }
    out.push(result.replace(/\s+$/, ''));
  }
  return out;
}

function analyzeSource(source: string, language: Language): CodeLine[] {
  const rawLines = source.split(/\r?\n/);
  const stripped = stripComments(source, language);
  const lines: CodeLine[] = [];
  rawLines.forEach((raw, index) => {
    const text = (stripped[index] ?? '').trimEnd();
    if (!text.trim()) return;
    lines.push({
      number: index + 1,
      raw,
      text,
      indent: text.length - text.trimStart().length,
      lower: text.trim().toLowerCase(),
    });
  });
  return lines;
}

/** Remove quoted literals so operator/identifier checks are not fooled by text. */
function stripStringLiterals(text: string): string {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ' ';
      continue;
    }
    out += ch;
  }
  return out;
}

function isStringLiteral(value: string): boolean {
  const t = value.trim();
  return (t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"));
}

function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      current += ch;
      if (ch === '\\') {
        current += text[i + 1] ?? '';
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function hasBalancedBrackets(text: string): boolean {
  const stack: string[] = [];
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  let quote: string | null = null;
  for (const ch of text) {
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') stack.push(ch);
    else if (ch === ')' || ch === ']' || ch === '}') {
      if (stack.pop() !== pairs[ch]) return false;
    }
  }
  return stack.length === 0;
}

/* ------------------------------------------------------------------ */
/* Pseudocode keywords                                                 */
/* ------------------------------------------------------------------ */

type PseudoKind =
  | 'start'
  | 'stop'
  | 'input'
  | 'print'
  | 'if'
  | 'elseif'
  | 'else'
  | 'endif'
  | 'while'
  | 'endwhile'
  | 'for'
  | 'endfor'
  | 'function'
  | 'endfunction'
  | 'return'
  | 'break'
  | 'continue';

function pseudoKind(text: string): PseudoKind | null {
  const upper = text.trim().toUpperCase();
  if (!upper) return null;
  const words = upper.split(/[\s(]+/);
  const first = words[0] ?? '';
  if (first === 'END') {
    const second = (words[1] ?? '').replace(/[^A-Z]/g, '');
    const map: Record<string, PseudoKind> = {
      IF: 'endif',
      WHILE: 'endwhile',
      FOR: 'endfor',
      FUNCTION: 'endfunction',
      FUNC: 'endfunction',
      PROCEDURE: 'endfunction',
      SUB: 'endfunction',
    };
    return map[second] ?? null;
  }
  if (first === 'ELSE') return (words[1] ?? '').replace(/[^A-Z]/g, '') === 'IF' ? 'elseif' : 'else';
  const map: Record<string, PseudoKind> = {
    START: 'start',
    BEGIN: 'start',
    STOP: 'stop',
    END: 'stop',
    INPUT: 'input',
    READ: 'input',
    PRINT: 'print',
    OUTPUT: 'print',
    DISPLAY: 'print',
    IF: 'if',
    ELSEIF: 'elseif',
    ENDIF: 'endif',
    WHILE: 'while',
    ENDWHILE: 'endwhile',
    FOR: 'for',
    ENDFOR: 'endfor',
    NEXT: 'endfor',
    FUNCTION: 'function',
    FUNC: 'function',
    PROCEDURE: 'function',
    SUB: 'function',
    ENDFUNCTION: 'endfunction',
    ENDFUNC: 'endfunction',
    ENDPROCEDURE: 'endfunction',
    RETURN: 'return',
    BREAK: 'break',
    CONTINUE: 'continue',
  };
  return map[first] ?? null;
}

/* ------------------------------------------------------------------ */
/* Structural analysis                                                 */
/* ------------------------------------------------------------------ */

interface FunctionRange {
  name: string;
  start: number;
  end: number;
}

function functionRanges(lines: CodeLine[], language: Language): FunctionRange[] {
  const ranges: FunctionRange[] = [];
  if (language === 'pseudocode') {
    for (let i = 0; i < lines.length; i += 1) {
      const match = /^FUNCTION\s+([A-Za-z_]\w*)\s*\(/i.exec(lines[i].text.trim());
      if (!match) continue;
      let depth = 0;
      let end = lines.length - 1;
      for (let j = i; j < lines.length; j += 1) {
        const kind = pseudoKind(lines[j].text);
        if (kind === 'function') depth += 1;
        if (kind === 'endfunction') {
          depth -= 1;
          if (depth === 0) {
            end = j;
            break;
          }
        }
      }
      ranges.push({ name: match[1], start: i, end });
    }
    return ranges;
  }
  if (language === 'python') {
    for (let i = 0; i < lines.length; i += 1) {
      const match = /^def\s+([A-Za-z_]\w*)\s*\(/.exec(lines[i].text.trim());
      if (!match) continue;
      let end = lines.length - 1;
      for (let j = i + 1; j < lines.length; j += 1) {
        if (lines[j].indent <= lines[i].indent) {
          end = j - 1;
          break;
        }
      }
      ranges.push({ name: match[1], start: i, end });
    }
    return ranges;
  }
  const definition = /^[A-Za-z_][\w\s*&:<>,]*\s+([A-Za-z_]\w*)\s*\([^;{}]*\)\s*\{?\s*$/;
  const control = /^(if|for|while|switch|else|do|catch)\b/;
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].text.trim();
    if (control.test(trimmed)) continue;
    const match = definition.exec(trimmed);
    if (!match) continue;
    let depth = 0;
    let started = false;
    let end = lines.length - 1;
    for (let j = i; j < lines.length; j += 1) {
      for (const ch of lines[j].text) {
        if (ch === '{') {
          depth += 1;
          started = true;
        } else if (ch === '}') {
          depth -= 1;
          if (started && depth === 0) {
            end = j;
            break;
          }
        }
      }
      if (started && depth === 0) {
        end = j;
        break;
      }
    }
    ranges.push({ name: match[1], start: i, end });
  }
  return ranges;
}

function maxLoopNesting(lines: CodeLine[], language: Language): number {
  if (language === 'pseudocode') {
    const stack: string[] = [];
    let max = 0;
    for (const line of lines) {
      const kind = pseudoKind(line.text);
      if (kind === 'endif') {
        const index = stack.lastIndexOf('if');
        if (index >= 0) stack.splice(index, 1);
        continue;
      }
      if (kind === 'endwhile') {
        const index = stack.lastIndexOf('while');
        if (index >= 0) stack.splice(index, 1);
        continue;
      }
      if (kind === 'endfor') {
        const index = stack.lastIndexOf('for');
        if (index >= 0) stack.splice(index, 1);
        continue;
      }
      if (kind === 'endfunction') {
        const index = stack.lastIndexOf('function');
        if (index >= 0) stack.splice(index, 1);
        continue;
      }
      if (kind === 'for' || kind === 'while') {
        const loops = stack.filter((entry) => entry === 'for' || entry === 'while').length;
        max = Math.max(max, loops + 1);
        stack.push(kind);
      } else if (kind === 'if' || kind === 'function') {
        stack.push(kind);
      }
    }
    return max;
  }
  if (language === 'python') {
    const stack: Array<{ indent: number; loop: boolean }> = [];
    let max = 0;
    for (const line of lines) {
      while (stack.length > 0 && line.indent <= stack[stack.length - 1].indent) stack.pop();
      const active = stack.filter((entry) => entry.loop).length;
      const code = line.text.trim();
      const text = stripStringLiterals(code);
      const loop = /^(for|while)\b/.test(text);
      if (loop) {
        max = Math.max(max, active + 1);
        stack.push({ indent: line.indent, loop: true });
      } else if (text.endsWith(':')) {
        stack.push({ indent: line.indent, loop: false });
      } else {
        max = Math.max(max, active);
      }
    }
    return max;
  }
  let depth = 0;
  let max = 0;
  const loopScopes: number[] = [];
  for (const line of lines) {
    const text = line.text;
    const active = loopScopes.filter((scope) => scope <= depth).length;
    const opens = (text.match(/\{/g) ?? []).length;
    const closes = (text.match(/\}/g) ?? []).length;
    const loopHeader = /^\s*(for|while)\s*\(/.test(text) || /^\s*do\b/.test(text);
    if (loopHeader) {
      loopScopes.push(depth + 1);
      max = Math.max(max, active + 1);
    } else {
      max = Math.max(max, active);
    }
    depth = Math.max(0, depth + opens - closes);
    for (let i = loopScopes.length - 1; i >= 0; i -= 1) {
      if (loopScopes[i] > depth) loopScopes.splice(i, 1);
    }
  }
  return max;
}

function collectInputNames(lines: CodeLine[], language: Language): string[] {
  const names = new Set<string>();
  for (const line of lines) {
    const text = line.text.trim();
    if (language === 'pseudocode') {
      const match = /^(?:INPUT|READ)\s+([A-Za-z_]\w*)/i.exec(text);
      if (match) names.add(match[1]);
    } else if (language === 'python') {
      const match = /^([A-Za-z_]\w*)\s*=\s*(?:int|float|str|bool)?\s*\(?\s*input\s*\(/i.exec(text);
      if (match) names.add(match[1]);
    } else {
      let match = /scanf\s*\(([^;]*)\)/.exec(text);
      if (match) {
        const addresses = match[1].match(/&\s*([A-Za-z_]\w*)/g) ?? [];
        for (const address of addresses) names.add(address.replace(/[&\s]/g, ''));
      }
      match = /\bcin\s*>>\s*([A-Za-z_]\w*)/.exec(text);
      if (match) names.add(match[1]);
      match = /getline\s*\(\s*(?:std::)?cin\s*,\s*([A-Za-z_]\w*)/.exec(text);
      if (match) names.add(match[1]);
    }
  }
  return [...names];
}

function loopHeaderLines(lines: CodeLine[], language: Language): CodeLine[] {
  return lines.filter((line) => {
    const text = line.text.trim();
    if (language === 'pseudocode') return /^(FOR|WHILE)\b/i.test(text);
    if (language === 'python') return /^(for|while)\b/.test(text);
    return /^(for|while)\s*\(/.test(text) || /^do\b/.test(text);
  });
}

function isOutputLine(text: string, language: Language): boolean {
  if (language === 'pseudocode') return /^(PRINT|OUTPUT|DISPLAY)\b/i.test(text.trim());
  if (language === 'python') return /^print\s*\(/.test(text.trim());
  return /\b(printf|puts|putchar)\s*\(/.test(text) || /\b(cout|std::cout)\s*<</.test(text);
}

interface Features {
  text: string;
  hasStatements: boolean;
  inputNames: string[];
  inputCount: number;
  hasOutput: boolean;
  outputCount: number;
  loops: number;
  maxLoopDepth: number;
  hasIf: boolean;
  hasFunction: boolean;
  hasArray: boolean;
  hasRecursion: boolean;
  hasArithmetic: boolean;
  hasString: boolean;
  boundedByInput: boolean;
  additionOnly: boolean;
  productOnly: boolean;
}

function buildFeatures(source: string, language: Language, lines: CodeLine[]): Features {
  const text = lines.map((line) => line.lower).join('\n');
  const plain = stripStringLiterals(text);
  const inputNames = collectInputNames(lines, language);
  const inputSet = new Set(inputNames.map((name) => name.toLowerCase()));
  const loopLines = loopHeaderLines(lines, language);
  const ranges = functionRanges(lines, language);
  const hasRecursion = ranges.some((range) => {
    for (let i = range.start + 1; i <= range.end && i < lines.length; i += 1) {
      if (new RegExp(`\\b${range.name}\\s*\\(`, 'i').test(lines[i].text)) return true;
    }
    return false;
  });
  const boundedByInput = loopLines.some((line) => {
    const identifiers = stripStringLiterals(line.text).match(/[A-Za-z_]\w*/g) ?? [];
    return identifiers.some((id) => inputSet.has(id.toLowerCase()));
  });
  const hasArithmetic = /[+\-*/%]/.test(plain);
  const outputLines = lines.filter((line) => isOutputLine(line.text, language));
  const outputText = outputLines.map((line) => stripStringLiterals(line.text)).join(' ');
  const additionOnly = /\+/.test(outputText) && !/[*]/.test(outputText);
  const productOnly = /\*/.test(outputText) && !/\+/.test(outputText);
  return {
    text,
    hasStatements: lines.length > 0,
    inputNames,
    inputCount: inputNames.length,
    hasOutput: outputLines.length > 0,
    outputCount: outputLines.length,
    loops: loopLines.length,
    maxLoopDepth: maxLoopNesting(lines, language),
    hasIf:
      language === 'pseudocode'
        ? lines.some((line) => {
            const kind = pseudoKind(line.text);
            return kind === 'if' || kind === 'elseif';
          })
        : language === 'python'
          ? lines.some((line) => /^(if|elif)\b/.test(line.text.trim()))
          : lines.some((line) => /^(if|else\s+if)\s*\(/.test(line.text.trim()) || /\bif\s*\(/.test(line.text)),
    hasFunction: ranges.length > 0,
    hasArray:
      /(^|[^A-Za-z0-9_])\[[^\]]*\]/.test(plain) ||
      /\b(array|list|malloc|calloc|realloc|new\s+[A-Za-z_]\w*\s*\[|vector|arraylist|append|push_back|dim)\b/i.test(plain),
    hasRecursion,
    hasArithmetic,
    hasString: /["']/.test(lines.map((line) => line.text).join('\n')),
    boundedByInput,
    additionOnly,
    productOnly,
  };
}

/* ------------------------------------------------------------------ */
/* Program titles and summaries                                        */
/* ------------------------------------------------------------------ */

function programTitle(features: Features): string {
  const { text } = features;
  const rules: Array<[RegExp, string]> = [
    [/factorial/, 'Factorial'],
    [/fibonacci/, 'Fibonacci sequence'],
    [/prime/, 'Prime number check'],
    [/fizz\s*buzz/, 'FizzBuzz'],
    [/bubble/, 'Bubble sort'],
    [/sort/, 'Sorting a list'],
    [/binary search/, 'Binary search'],
    [/search|find/, 'Searching a list'],
    [/average|mean/, 'Average of numbers'],
    [/grade|grading|score band|marks/, 'Grade calculator'],
    [/temperature|celsius|fahrenheit|kelvin/, 'Temperature conversion'],
    [/swap|exchange/, 'Swapping two variables'],
    [/reverse|palindrome/, 'Reversing a value'],
    [/multiplication square|times square|square table/, 'Multiplication square'],
    [/times table|multiplication table|table of/, 'Times table'],
    [/password|passcode/, 'Password check'],
    [/\batm\b|withdraw|balance/, 'ATM menu'],
    [/area|radius|circle/, 'Area of a circle'],
    [/hello|greeting/, 'Greeting'],
    [/even|odd/, 'Even or odd'],
    [/largest|biggest|greatest|maximum|max\b/, 'Largest value'],
    [/smallest|minimum|min\b|least/, 'Smallest value'],
    [/countdown|count down|liftoff|lift off/, 'Countdown'],
    [/count|counter/, 'Counting loop'],
  ];
  for (const [pattern, title] of rules) {
    if (pattern.test(text)) return title;
  }
  if (/sum|total|add|addition/.test(text)) {
    return features.inputCount === 2 && features.loops === 0 && features.hasOutput ? 'Sum of two numbers' : 'Summing values';
  }
  if (
    features.inputCount >= 2 &&
    features.loops === 0 &&
    features.hasOutput &&
    !features.hasIf &&
    !features.hasFunction
  ) {
    if (features.productOnly) return 'Product of two numbers';
    if (features.additionOnly) return 'Sum of two numbers';
  }
  if (features.maxLoopDepth >= 2) return 'Nested loops';
  if (features.loops > 0) return features.inputCount > 0 ? 'Loop over input' : 'Counting loop';
  if (features.hasFunction) return 'Function demo';
  if (features.hasIf) return 'Conditional check';
  if (features.inputCount > 0 && features.hasOutput) return 'Input and output';
  if (features.hasOutput) return 'Displaying a value';
  return 'Straight-line program';
}

function outputVerb(language: Language): string {
  if (language === 'pseudocode') return 'PRINT';
  if (language === 'python') return 'print()';
  return 'printf';
}

function programSummary(features: Features, language: Language): string {
  if (!features.hasStatements) {
    return 'This program has no statements yet, so there is nothing to walk through. Add a START block (or a first instruction) and the explanation will build itself.';
  }
  const sentences: string[] = [];
  if (features.inputCount > 0) {
    const names = features.inputNames.slice(0, 3).map((name) => `\`${name}\``).join(', ');
    const plural = features.inputCount === 1 ? 'value' : 'values';
    sentences.push(
      `The program reads ${features.inputCount} ${plural} from the user${names ? ` (${names})` : ''} and works with ${features.inputCount === 1 ? 'it' : 'them'}.`,
    );
  } else {
    sentences.push('The program runs a fixed set of steps without asking for any input.');
  }
  if (features.maxLoopDepth >= 2) {
    sentences.push(
      'It uses nested loops, so the inner block runs once for every combination of the outer and inner counters.',
    );
  } else if (features.loops > 0 && features.hasIf) {
    sentences.push('It repeats work in a loop and makes a decision inside the repetition.');
  } else if (features.loops > 0) {
    sentences.push(
      features.boundedByInput
        ? 'It uses one loop whose number of passes depends on a value read from the user.'
        : 'It uses one loop to repeat a block of work.',
    );
  } else if (features.hasIf) {
    sentences.push('It makes a decision with a conditional and runs only the branch whose condition is true.');
  } else {
    sentences.push('The statements run in order once, with no branching or repetition.');
  }
  if (features.hasFunction) {
    sentences.push('A function bundles part of the logic so it can be called by name, and its result is handed back with RETURN.');
  } else if (features.hasOutput) {
    sentences.push(
      `Results are displayed with ${outputVerb(language)}${features.outputCount > 1 ? ` on ${features.outputCount} separate lines` : ''}.`,
    );
  } else {
    sentences.push('It produces no visible output.');
  }
  return sentences.slice(0, 3).join(' ');
}

function conceptList(features: Features): string[] {
  const concepts = new Set<string>();
  const add = (name: string) => concepts.add(name);
  if (features.inputCount > 0 || features.outputCount > 0 || /\w\s*(?:\+=|-=|\*=|\/=|%=|=)/.test(features.text)) {
    add('variables');
  }
  if (features.inputCount > 0 || features.outputCount > 0) add('input/output');
  if (features.hasIf) add('selection');
  if (features.loops > 0) add('iteration');
  if (features.hasFunction) add('functions');
  if (features.hasArray) add('arrays');
  if (features.hasRecursion) add('recursion');
  if (features.hasString) add('string handling');
  if (features.hasArithmetic) add('arithmetic');
  const order = [
    'variables',
    'input/output',
    'selection',
    'iteration',
    'functions',
    'arrays',
    'recursion',
    'string handling',
    'arithmetic',
  ];
  return order.filter((name) => concepts.has(name));
}

function buildComplexity(features: Features): CodeExplanation['complexity'] {
  const depth = features.maxLoopDepth;
  const time = depth <= 0 ? 'O(1)' : depth === 1 ? 'O(n)' : depth === 2 ? 'O(n²)' : 'O(n³)';
  const space = features.hasArray ? 'O(n)' : 'O(1)';
  let loopNote: string;
  if (depth <= 0) {
    loopNote = 'No loops are present, so the running time is constant.';
  } else if (depth === 1) {
    loopNote = features.boundedByInput
      ? 'The single loop runs once per input value n, so the work grows linearly with n.'
      : 'The single loop repeats a fixed amount of work, so the time grows linearly with the number of repetitions.';
  } else {
    const label = depth === 2 ? 'n²' : 'n³';
    loopNote = `${depth} nested loops multiply their repetitions, so the work grows with ${label}.`;
  }
  const spaceNote = features.hasArray
    ? ' A collection of values is stored, so memory grows with the number of elements.'
    : ' Only a few scalar variables are kept, so memory stays constant.';
  return { time, space, note: loopNote + spaceNote };
}

/* ------------------------------------------------------------------ */
/* Line-by-line descriptions                                           */
/* ------------------------------------------------------------------ */

function describePrint(text: string, keyword: string): string {
  let rest = text.trim().replace(new RegExp(`^${keyword}\\b`, 'i'), '').trim();
  if (rest.startsWith('(') && rest.endsWith(')')) rest = rest.slice(1, -1);
  const parts = splitTopLevel(rest);
  if (parts.length === 0) return 'displays an empty line.';
  const described = parts.map((part) => (isStringLiteral(part) ? part : `\`${part}\``)).join(', ');
  return `displays ${described}.`;
}

function pseudoCondition(text: string): string {
  let condition = text.trim().replace(/^(ELSE\s+IF|IF|WHILE)\b/i, '');
  condition = condition.replace(/\bTHEN\b\s*$/i, '').replace(/\bDO\b\s*$/i, '');
  return condition.trim();
}

function describePseudo(text: string): string {
  const kind = pseudoKind(text);
  const upper = text.toUpperCase();
  if (kind === 'start') return 'marks the start of the program.';
  if (kind === 'stop') return 'marks the end of the program.';
  if (kind === 'input') {
    const match = /^(?:INPUT|READ)\s+([A-Za-z_]\w*)/i.exec(text.trim());
    return `reads a value for \`${match?.[1] ?? 'the variable'}\` from the user.`;
  }
  if (kind === 'print' || /^(OUTPUT|DISPLAY)\b/i.test(text)) {
    return describePrint(text, text.trim().split(/\s+/)[0] ?? 'PRINT');
  }
  if (kind === 'if') {
    return `checks whether ${pseudoCondition(text)}; when that is true the next block runs.`;
  }
  if (kind === 'elseif') {
    return `checks the next condition ${pseudoCondition(text)} instead of the one above.`;
  }
  if (kind === 'else') return 'otherwise runs the alternative block.';
  if (kind === 'endif') return 'ends the conditional block.';
  if (kind === 'while') return `repeats the block while ${pseudoCondition(text)} stays true.`;
  if (kind === 'endwhile') return 'ends the while loop.';
  if (kind === 'for') {
    const match = /^FOR\s+([A-Za-z_]\w*)\s*=\s*(.+?)\s+TO\s+(.+?)(?:\s+STEP\s+(.+))?$/i.exec(text.trim());
    if (match) {
      return match[4]
        ? `repeats the block for \`${match[1]}\` from ${match[2].trim()} to ${match[3].trim()} in steps of ${match[4].trim()}.`
        : `repeats the block for \`${match[1]}\` from ${match[2].trim()} to ${match[3].trim()} inclusive.`;
    }
    return 'repeats the following block for each value of the loop counter.';
  }
  if (kind === 'endfor') return 'ends the for loop.';
  if (kind === 'function') {
    const match = /^FUNCTION\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/i.exec(text.trim());
    const params = (match?.[2] ?? '').trim();
    return `defines the function \`${match?.[1] ?? 'unknown'}\`${params ? `, which takes ${params}` : ' with no parameters'}.`;
  }
  if (kind === 'endfunction') return 'ends the function definition.';
  if (kind === 'return') {
    const value = text.trim().replace(/^RETURN\b/i, '').trim();
    return value ? `returns \`${value}\` to whoever called the function.` : 'returns from the function.';
  }
  if (kind === 'break') return 'leaves the loop immediately.';
  if (kind === 'continue') return 'skips to the next pass of the loop.';
  const assign = /^([A-Za-z_]\w*)\s*(\[[^\]]*\])?\s*(\+=|-=|\*=|\/=|%=|=)\s*(.+)$/.exec(text.trim());
  if (assign) {
    const target = assign[2] ? `\`${assign[1]}${assign[2]}\`` : `\`${assign[1]}\``;
    if (assign[3] === '=') return `sets ${target} to \`${assign[4].trim()}\`.`;
    const verbs: Record<string, string> = { '+=': 'increases', '-=': 'decreases', '*=': 'multiplies', '/=': 'divides', '%=': 'reduces' };
    return `${verbs[assign[3]] ?? 'updates'} ${target} by \`${assign[4].trim()}\`.`;
  }
  if (/^[A-Za-z_]\w*\s*\(.*\)$/.test(text.trim())) {
    const name = /^([A-Za-z_]\w*)/.exec(text.trim())?.[1] ?? 'a function';
    return `calls \`${name}\` and ignores or uses its result.`;
  }
  if (/^\s*(TRUE|FALSE)\s*$/i.test(text)) return 'evaluates a true/false value.';
  if (upper.startsWith('SET ')) {
    const rest = text.trim().slice(4).trim();
    return `stores the result of \`${rest}\`.`;
  }
  return `runs \`${text.trim()}\`.`;
}

function describePython(text: string): string {
  const trimmed = text.trim();
  if (/^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/.test(trimmed)) {
    const match = /^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/.exec(trimmed);
    const params = (match?.[2] ?? '').trim();
    return `defines the function \`${match?.[1] ?? 'unknown'}\`${params ? ` with parameters ${params}` : ' with no parameters'}.`;
  }
  if (/^class\s+([A-Za-z_]\w*)/.test(trimmed)) {
    const match = /^class\s+([A-Za-z_]\w*)/.exec(trimmed);
    return `defines the class \`${match?.[1] ?? 'unknown'}\`.`;
  }
  if (/^(import|from)\b/.test(trimmed)) return `brings in extra code with \`${trimmed}\`.`;
  if (/^(if|elif)\b/.test(trimmed)) {
    const condition = trimmed.replace(/^(if|elif)\b/, '').replace(/:\s*$/, '').trim();
    return `checks whether ${condition}; the indented block runs only when it is true.`;
  }
  if (/^else\s*:/.test(trimmed)) return 'otherwise runs the alternative indented block.';
  if (/^while\b/.test(trimmed)) {
    const condition = trimmed.replace(/^while\b/, '').replace(/:\s*$/, '').trim();
    return `repeats the indented block while ${condition} stays true.`;
  }
  if (/^for\b/.test(trimmed)) {
    const range = /^for\s+([A-Za-z_]\w*)\s+in\s+range\s*\(([^)]*)\)/.exec(trimmed);
    if (range) {
      const args = splitTopLevel(range[2]);
      if (args.length === 1) return `repeats the block for \`${range[1]}\` from 0 up to ${args[0]} (not including ${args[0]}).`;
      return `repeats the block for \`${range[1]}\` from ${args[0]} up to ${args[1]} (not including ${args[1]}).`;
    }
    const iter = /^for\s+(.+?)\s+in\s+(.+?):/.exec(trimmed);
    return iter ? `visits every item of ${iter[2].trim()}, binding each one to \`${iter[1].trim()}\`.` : 'repeats the block for each item in a sequence.';
  }
  if (/^return\b/.test(trimmed)) {
    const value = trimmed.replace(/^return\b/, '').trim();
    return value ? `returns \`${value}\` to the caller.` : 'leaves the function early.';
  }
  if (/^print\s*\(/.test(trimmed)) return describePrint(trimmed, 'print');
  const inputAssign = /^([A-Za-z_]\w*)\s*=\s*(?:int|float|str|bool)?\s*\(?\s*input\s*\(/i.exec(trimmed);
  if (inputAssign) return `reads a value from the user and stores it in \`${inputAssign[1]}\`.`;
  if (/^(pass|break|continue)\s*$/.test(trimmed)) {
    return trimmed === 'pass' ? 'does nothing; it is a placeholder.' : `${trimmed}s the loop.`;
  }
  const assign = /^([A-Za-z_]\w*)\s*(\[[^\]]*\])?\s*(=|\+=|-=|\*=|\/=|%=)\s*(.+)$/.exec(trimmed);
  if (assign) {
    const target = assign[2] ? `\`${assign[1]}${assign[2]}\`` : `\`${assign[1]}\``;
    if (assign[3] === '=') return `sets ${target} to \`${assign[4].trim()}\`.`;
    return `updates ${target} with \`${assign[4].trim()}\`.`;
  }
  if (/^[A-Za-z_][\w.]*\s*\(.*\)\s*$/.test(trimmed)) {
    const name = /^([A-Za-z_][\w.]*)/.exec(trimmed)?.[1] ?? 'a function';
    return `calls \`${name}\` with the values in the brackets.`;
  }
  return `runs \`${trimmed}\`.`;
}

function describeC(text: string, language: Language): string {
  const trimmed = text.trim();
  if (/^#\s*include/.test(trimmed)) return `brings in the library named in \`${trimmed}\`.`;
  if (/^#\s*define/.test(trimmed)) return `defines a constant or macro: \`${trimmed}\`.`;
  if (/^(using\s+namespace|namespace)\b/.test(trimmed)) return `makes the names in a library available without a prefix.`;
  if (/\bmain\s*\(/.test(trimmed)) return 'starts the main program; this is where execution begins.';
  if (/^(if|else\s+if)\s*\(/.test(trimmed)) {
    const open = trimmed.indexOf('(');
    const close = trimmed.lastIndexOf(')');
    const condition = open >= 0 && close > open ? trimmed.slice(open + 1, close).trim() : 'a condition';
    return `checks whether ${condition}; the braced block runs only when it is true.`;
  }
  if (/^else\b/.test(trimmed)) return 'otherwise runs the alternative braced block.';
  if (/^for\s*\(/.test(trimmed)) {
    const open = trimmed.indexOf('(');
    const close = trimmed.lastIndexOf(')');
    const header = open >= 0 && close > open ? trimmed.slice(open + 1, close) : '';
    const parts = header.split(';');
    if (parts.length === 3) {
      return `repeats the block: it starts with \`${parts[0].trim()}\`, continues while \`${parts[1].trim()}\`, and does \`${parts[2].trim()}\` after each pass.`;
    }
    return 'repeats the following block.';
  }
  if (/^while\s*\(/.test(trimmed)) {
    const open = trimmed.indexOf('(');
    const close = trimmed.lastIndexOf(')');
    const condition = open >= 0 && close > open ? trimmed.slice(open + 1, close).trim() : 'a condition';
    return `repeats the braced block while ${condition} stays true.`;
  }
  if (/^do\b/.test(trimmed)) return 'begins a block that repeats until its while condition becomes false.';
  if (/^return\b/.test(trimmed)) {
    const value = trimmed.replace(/^return\b/, '').replace(/;\s*$/, '').trim();
    return value ? `returns \`${value}\` to the caller.` : 'leaves the function.';
  }
  if (/^(printf|puts|putchar)\s*\(/.test(trimmed)) return describePrint(trimmed, /^(printf|puts|putchar)/.exec(trimmed)?.[1] ?? 'printf');
  if (/\b(cout|std::cout)\s*<</.test(trimmed)) {
    const values = splitTopLevel(trimmed.replace(/^.*?<</, '').replace(/;\s*$/, ''));
    return `displays ${values.map((value) => `\`${value}\``).join(', ')} on the screen.`;
  }
  if (/\b(cin|std::cin)\s*>>/.test(trimmed)) {
    const names = trimmed.replace(/^.*?>>/, '').replace(/;\s*$/, '').split('>>').map((part) => part.trim());
    return `reads values into ${names.map((name) => `\`${name}\``).join(', ')} from the keyboard.`;
  }
  if (/^scanf\s*\(/.test(trimmed)) {
    const addresses = trimmed.match(/&\s*([A-Za-z_]\w*)/g) ?? [];
    const names = addresses.map((address) => address.replace(/[&\s]/g, ''));
    return names.length > 0
      ? `reads values into ${names.map((name) => `\`${name}\``).join(', ')} using the format in the string.`
      : 'reads values from the keyboard.';
  }
  if (/^(break|continue)\b/.test(trimmed)) {
    return trimmed.startsWith('break') ? 'leaves the loop immediately.' : 'skips to the next pass of the loop.';
  }
  if (/^[{}]\s*$/.test(trimmed)) return '';
  const declaration = /^(?:const\s+)?(?:unsigned\s+|signed\s+|long\s+|short\s+)*(int|char|float|double|bool|string|auto|size_t|vector|map|set)\s+(.+?);?\s*$/.exec(trimmed);
  if (declaration) {
    const names = splitTopLevel(declaration[2]).map((part) => part.replace(/=.*$/, '').trim());
    const cleaned = names.map((name) => name.replace(/^\*+/, '').replace(/\[[^\]]*\]$/, '').trim()).filter(Boolean);
    return `creates ${cleaned.length > 1 ? 'the variables' : 'the variable'} ${cleaned.map((name) => `\`${name}\``).join(', ')} as ${declaration[1]}.`;
  }
  const assign = /^([A-Za-z_]\w*)\s*(\[[^\]]*\])?\s*(=|\+=|-=|\*=|\/=|%=|\+\+|--)\s*(.*?)\s*;?\s*$/.exec(trimmed);
  if (assign) {
    const target = assign[2] ? `\`${assign[1]}${assign[2]}\`` : `\`${assign[1]}\``;
    if (assign[3] === '=') return `sets ${target} to \`${assign[4].trim()}\`.`;
    return `updates ${target}.`;
  }
  if (/^[A-Za-z_]\w*\s*\(.*\)\s*;?$/.test(trimmed)) {
    const name = /^([A-Za-z_]\w*)/.exec(trimmed)?.[1] ?? 'a function';
    return `calls \`${name}\`${language === 'cpp' ? '' : ''}.`;
  }
  return `runs \`${trimmed}\`.`;
}

function describeLine(line: CodeLine, language: Language): string {
  if (language === 'pseudocode') return describePseudo(line.text);
  if (language === 'python') return describePython(line.text);
  return describeC(line.text, language);
}

/* ------------------------------------------------------------------ */
/* explainProgram                                                      */
/* ------------------------------------------------------------------ */

export function explainProgram(source: string, language: Language): CodeExplanation {
  const lines = analyzeSource(source, language);
  const features = buildFeatures(source, language, lines);
  const steps = lines
    .filter((line) => !/^[{};]+\s*$/.test(line.text.trim()))
    .map((line) => ({ line: line.number, text: describeLine(line, language) }))
    .filter((step) => step.text.length > 0);
  const concepts = conceptList(features);
  if (!features.hasStatements) {
    return {
      title: 'Empty program',
      summary:
        'This program is empty, so there is nothing to explain yet. Type a few lines and the walkthrough will describe what each one does.',
      steps,
      complexity: { time: 'O(1)', space: 'O(1)', note: 'Nothing runs yet, so there is no work to measure.' },
      concepts,
    };
  }
  return {
    title: programTitle(features),
    summary: programSummary(features, language),
    steps,
    complexity: buildComplexity(features),
    concepts,
  };
}

/* ------------------------------------------------------------------ */
/* reviewProgram                                                       */
/* ------------------------------------------------------------------ */

const SEVERITY_WEIGHT: Record<FindingSeverity, number> = { error: 25, warning: 10, info: 3 };
const SEVERITY_RANK: Record<FindingSeverity, number> = { error: 0, warning: 1, info: 2 };

const RESERVED_LOWER = new Set<string>([
  // shared
  'true', 'false', 'and', 'or', 'not', 'null', 'none',
  // pseudocode
  'start', 'begin', 'stop', 'end', 'input', 'read', 'print', 'output', 'display',
  'if', 'then', 'else', 'elseif', 'endif', 'while', 'do', 'endwhile', 'for', 'to',
  'endfor', 'next', 'step', 'function', 'func', 'procedure', 'sub', 'endfunction',
  'endfunc', 'endprocedure', 'return', 'break', 'continue', 'set', 'length', 'mod',
  // python
  'def', 'elif', 'in', 'range', 'print', 'input', 'int', 'str', 'float', 'bool',
  'list', 'dict', 'set', 'tuple', 'len', 'import', 'from', 'as', 'class', 'try',
  'except', 'finally', 'with', 'pass', 'lambda', 'self', 'raise', 'yield', 'global',
  'nonlocal', 'is', 'del', 'assert',
  // c / c++
  'int', 'char', 'double', 'void', 'long', 'short', 'unsigned', 'signed', 'const',
  'static', 'struct', 'typedef', 'switch', 'case', 'default', 'sizeof', 'include',
  'define', 'main', 'printf', 'scanf', 'puts', 'gets', 'putchar', 'getchar', 'fgets',
  'cout', 'cin', 'cerr', 'endl', 'std', 'string', 'vector', 'auto', 'using',
  'namespace', 'malloc', 'calloc', 'realloc', 'free', 'exit', 'new', 'delete',
  'public', 'private', 'protected', 'template', 'typename', 'class', 'map',
]);

interface AddFinding {
  (finding: ReviewFinding): void;
}

function makeAdder(findings: ReviewFinding[]): AddFinding {
  const seen = new Set<string>();
  return (finding) => {
    const key = `${finding.line}|${finding.rule}|${finding.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push(finding);
  };
}

function hasSingleEquals(expression: string): boolean {
  const text = stripStringLiterals(expression);
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== '=') continue;
    const previous = text[i - 1] ?? '';
    const next = text[i + 1] ?? '';
    if (next === '=') {
      i += 1;
      continue;
    }
    if (previous === '=' || previous === '!' || previous === '<' || previous === '>' || previous === ':') continue;
    return true;
  }
  return false;
}

function conditionOf(line: CodeLine, language: Language): string | null {
  const text = line.text.trim();
  if (language === 'pseudocode') {
    if (!/^(IF|ELSE\s+IF|WHILE)\b/i.test(text)) return null;
    return pseudoCondition(text);
  }
  if (language === 'python') {
    if (!/^(if|elif|while)\b/.test(text)) return null;
    return text.replace(/^(if|elif|while)\b/, '').replace(/:\s*$/, '').trim();
  }
  if (!/^(if|while)\s*\(/.test(text) && !/^else\s+if\s*\(/.test(text)) return null;
  const open = text.indexOf('(');
  const close = text.lastIndexOf(')');
  return open >= 0 && close > open ? text.slice(open + 1, close) : null;
}

function hasBreakOrReturn(lines: CodeLine[], language: Language): boolean {
  if (language === 'pseudocode') {
    return lines.some((line) => {
      const kind = pseudoKind(line.text);
      return kind === 'break' || kind === 'return';
    });
  }
  return lines.some((line) => /\b(break|return)\b/.test(line.text));
}

function alwaysTrueLoop(text: string, language: Language): boolean {
  const trimmed = text.trim();
  if (language === 'pseudocode') return /^WHILE\s+(TRUE|1)\b/i.test(trimmed) || /^WHILE\s*\(\s*(TRUE|1)\s*\)/i.test(trimmed);
  if (language === 'python') return /^while\s+(True|1)\b/.test(trimmed);
  return /^while\s*\(\s*(1|true)\s*\)/i.test(trimmed) || /^for\s*\(\s*;\s*;\s*\)/.test(trimmed);
}

function reviewPython(lines: CodeLine[], add: AddFinding): void {
  let previous: CodeLine | null = null;
  for (const line of lines) {
    const code = line.text.trim();
    const header = /^(if|elif|else|for|while|def|class|try|except|finally|with|async\s+def)\b/.test(code);
    if (header && !/:\s*$/.test(code) && !/:\s+\S/.test(code)) {
      add({
        severity: 'error',
        line: line.number,
        message: 'This Python block header is missing the colon at the end.',
        fix: `End the line with ":" — for example "${code}:".`,
        rule: 'python/missing-colon',
      });
    }
    if (/^print\s+[^(\s]/.test(code)) {
      add({
        severity: 'error',
        line: line.number,
        message: 'print is called without brackets, which is Python 2 syntax.',
        fix: 'Use print(value) or print("text", value).',
        rule: 'python/print-parentheses',
      });
    }
    if (stripStringLiterals(code).includes(';')) {
      add({
        severity: 'warning',
        line: line.number,
        message: 'Semicolons are not needed in Python and usually hide a mistake.',
        fix: 'Remove the ";" and put the next statement on its own line.',
        rule: 'python/semicolon',
      });
    }
    if (previous) {
      const previousOpens = /:\s*$/.test(previous.text.trim());
      const continues =
        !hasBalancedBrackets(previous.text) ||
        /[,+\-*/%\\=]\s*$/.test(previous.text) ||
        /\b(and|or|not)\s*$/.test(previous.text);
      if (line.indent > previous.indent && !previousOpens && !continues) {
        add({
          severity: 'error',
          line: line.number,
          message: `This line is indented more than line ${previous.number}, but line ${previous.number} does not open a block.`,
          fix: `Match the indentation above, or add ":" to line ${previous.number} if it should start a block.`,
          rule: 'python/unexpected-indent',
        });
      } else if (previousOpens && line.indent - previous.indent > 8) {
        add({
          severity: 'warning',
          line: line.number,
          message: `The indentation jumps by ${line.indent - previous.indent} spaces, which is more than one level.`,
          fix: 'Use four spaces (or one tab) per level so the block structure is obvious.',
          rule: 'python/indent-jump',
        });
      }
    }
    previous = line;
  }
}

function cMissingSemicolon(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.startsWith('#')) return false;
  if (/^[{}]+\s*$/.test(trimmed)) return false;
  if (/^[{}]/.test(trimmed)) return false;
  if (/[;{}:,]$/.test(trimmed) || trimmed.endsWith('\\')) return false;
  if (/[+\-*/%=&|<>?:.(]$/.test(trimmed)) return false;
  if (/^(if|for|while|switch|else|do|case|default|catch|try)\b/.test(trimmed)) return false;
  if (/^(struct|class|enum|namespace|typedef|union|template)\b/.test(trimmed)) return false;
  if (/^(public|private|protected|using|friend)\b/.test(trimmed)) return false;
  if (/^[A-Za-z_][\w\s*&:<>,]*\s+[A-Za-z_]\w*\s*\([^;{}]*\)\s*$/.test(trimmed)) return false;
  if (!hasBalancedBrackets(trimmed)) return false;
  return (
    /^(return|break|continue|delete|throw|goto)\b/.test(trimmed) ||
    /^(printf|scanf|puts|gets|putchar|getchar|cout|cin|std::|free|exit)\b/.test(trimmed) ||
    /^(const\s+)?(unsigned\s+|signed\s+|long\s+|short\s+)*(int|char|float|double|bool|void|string|auto|size_t|vector|map|set)\b/.test(trimmed) ||
    /^[A-Za-z_]\w*(\s*\.\s*\w+|\s*->\s*\w+|\s*\[[^\]]*\])*\s*(=|\+=|-=|\*=|\/=|%=|\+\+|--)/.test(trimmed) ||
    /^[A-Za-z_]\w*\s*\(.*\)\s*$/.test(trimmed) ||
    /^[A-Za-z_][\w:<>]*\s+[A-Za-z_]\w*(\[[^\]]*\])?\s*$/.test(trimmed)
  );
}

function printfArgumentCount(line: string): { placeholders: number; args: number } | null {
  const start = line.indexOf('printf');
  if (start < 0) return null;
  const open = line.indexOf('(', start);
  if (open < 0) return null;
  const close = line.lastIndexOf(')');
  if (close <= open) return null;
  const inner = line.slice(open + 1, close);
  const format = /^\s*"((?:[^"\\]|\\.)*)"/.exec(inner);
  if (!format) return null;
  const formatText = format[1].replace(/%%/g, '');
  const matches = formatText.match(/%[-+ 0#]*\d*(?:\.\d+)?[diuoxXfFeEgGaAcsp]/g) ?? [];
  const rest = inner.slice(inner.indexOf(format[0]) + format[0].length).trim();
  const args = rest.startsWith(',') ? splitTopLevel(rest.slice(1)).length : 0;
  return { placeholders: matches.length, args };
}

function reviewC(lines: CodeLine[], add: AddFinding, language: Language): void {
  const source = lines.map((line) => line.text).join('\n');
  const firstPrintf = lines.find((line) => /\b(printf|scanf|puts|putchar|getchar|fgets)\s*\(/.test(line.text));
  const hasStdio = /#\s*include\s*[<"](?:cstdio|stdio\.h|iomanip)[>"]/.test(source);
  if (firstPrintf && !hasStdio) {
    add({
      severity: 'warning',
      line: firstPrintf.number,
      message: 'A C input/output function is used but <stdio.h> is not included.',
      fix: 'Add #include <stdio.h> at the top of the file.',
      rule: 'c/missing-include',
    });
  }
  const firstCout = lines.find((line) => /\b(cout|cin|cerr)\b/.test(line.text));
  const hasIostream = /#\s*include\s*[<"]iostream[>"]/.test(source);
  if (firstCout && !hasIostream) {
    add({
      severity: 'warning',
      line: firstCout.number,
      message: 'cout/cin are used but <iostream> is not included.',
      fix: 'Add #include <iostream> at the top of the file.',
      rule: 'cpp/missing-include',
    });
  }
  for (const line of lines) {
    if (cMissingSemicolon(line.text)) {
      add({
        severity: 'error',
        line: line.number,
        message: 'This statement is missing its semicolon.',
        fix: 'Add ";" at the end of the line.',
        rule: 'c/missing-semicolon',
      });
    }
    if (/printf\s*\(/.test(line.text)) {
      const counts = printfArgumentCount(line.text);
      if (counts && counts.placeholders !== counts.args) {
        add({
          severity: 'warning',
          line: line.number,
          message: `printf has ${counts.placeholders} format specifier(s) but ${counts.args} value(s) are passed.`,
          fix: 'Match every % placeholder with exactly one argument, or remove the extra values.',
          rule: 'c/printf-arguments',
        });
      }
    }
    if (/[\/%]\s*0(?![.\d])/.test(stripStringLiterals(line.text))) {
      add({
        severity: 'error',
        line: line.number,
        message: 'This divides by the literal 0, which is undefined.',
        fix: 'Check the divisor, or guard against zero before dividing.',
        rule: 'logic/division-by-zero',
      });
    }
  }
  const mainLine = lines.find((line) => /\bint\s+main\s*\(/.test(line.text));
  if (mainLine && !lines.some((line) => /^\s*return\s+(0|EXIT_SUCCESS)\s*;/.test(line.text))) {
    add({
      severity: 'info',
      line: mainLine.number,
      message: 'main() does not explicitly return 0.',
      fix: 'Add "return 0;" just before the final closing brace.',
      rule: 'c/missing-return-main',
    });
  }
  const usesCout = lines.some((line) => /\bcout\b/.test(line.text));
  if (usesCout && language === 'cpp' && !/using\s+namespace\s+std\s*;/.test(source) && !/std::cout/.test(source)) {
    add({
      severity: 'warning',
      line: lines.find((line) => /\bcout\b/.test(line.text))?.number ?? 1,
      message: 'cout is used without "using namespace std;" or the std:: prefix.',
      fix: 'Add "using namespace std;" after the includes, or write std::cout.',
      rule: 'cpp/missing-std-namespace',
    });
  }
}

type PseudoBlock = 'if' | 'while' | 'for' | 'function';

function pseudoBlockName(kind: PseudoBlock): string {
  return kind.toUpperCase();
}

function pseudoEndKeyword(kind: PseudoBlock): string {
  return `END${kind === 'if' ? 'IF' : kind === 'while' ? 'WHILE' : kind === 'for' ? 'FOR' : 'FUNCTION'}`;
}

function reviewPseudocode(lines: CodeLine[], add: AddFinding): void {
  const stack: Array<{ kind: PseudoBlock; line: number }> = [];
  for (const line of lines) {
    const kind = pseudoKind(line.text);
    if (!kind) continue;
    if (kind === 'if') {
      if (!/\bTHEN\b/.test(line.text.toUpperCase())) {
        add({
          severity: 'error',
          line: line.number,
          message: 'IF is missing THEN at the end of the condition.',
          fix: 'Write IF <condition> THEN and close the block with ENDIF.',
          rule: 'pseudo/if-missing-then',
        });
      }
      stack.push({ kind: 'if', line: line.number });
      continue;
    }
    if (kind === 'while') {
      stack.push({ kind: 'while', line: line.number });
      continue;
    }
    if (kind === 'for') {
      const upper = line.text.toUpperCase();
      if (!/\bTO\b/.test(upper) && !/\bEACH\b/.test(upper) && !/\bIN\b/.test(upper)) {
        add({
          severity: 'error',
          line: line.number,
          message: 'FOR is missing the TO part of its range.',
          fix: 'Write FOR i = 1 TO n, then close the loop with ENDFOR.',
          rule: 'pseudo/for-missing-to',
        });
      }
      if (!/\bEACH\b/.test(upper) && !/\bIN\b/.test(upper)) stack.push({ kind: 'for', line: line.number });
      continue;
    }
    if (kind === 'function') {
      stack.push({ kind: 'function', line: line.number });
      continue;
    }
    if (kind === 'endif' || kind === 'endwhile' || kind === 'endfor' || kind === 'endfunction') {
      const expected: PseudoBlock =
        kind === 'endif' ? 'if' : kind === 'endwhile' ? 'while' : kind === 'endfor' ? 'for' : 'function';
      const index = stack.map((entry) => entry.kind).lastIndexOf(expected);
      if (index < 0) {
        add({
          severity: 'error',
          line: line.number,
          message: `${pseudoEndKeyword(expected)} has no matching ${pseudoBlockName(expected)} block.`,
          fix: `Remove this line or add the matching ${pseudoBlockName(expected)} above it.`,
          rule: 'pseudo/unmatched-end',
        });
      } else if (index !== stack.length - 1) {
        const open = stack[stack.length - 1];
        add({
          severity: 'error',
          line: line.number,
          message: `${pseudoEndKeyword(expected)} closes the ${pseudoBlockName(expected)} block, but the ${pseudoBlockName(open.kind)} opened on line ${open.line} is still open.`,
          fix: `Close the ${pseudoBlockName(open.kind)} block first, or move this ${pseudoEndKeyword(expected)} after it.`,
          rule: 'pseudo/mismatched-end',
        });
        stack.splice(index, 1);
      } else {
        stack.pop();
      }
    }
  }
  for (const open of stack) {
    add({
      severity: 'error',
      line: open.line,
      message: `${pseudoBlockName(open.kind)} block is never closed with ${pseudoEndKeyword(open.kind)}.`,
      fix: `Add ${pseudoEndKeyword(open.kind)} after the block.`,
      rule: 'pseudo/unclosed-block',
    });
  }
}

function assignmentTargets(text: string, language: Language): Set<string> {
  const targets = new Set<string>();
  const trimmed = text.trim();
  if (language === 'pseudocode') {
    const input = /^(?:INPUT|READ)\s+([A-Za-z_]\w*)/i.exec(trimmed);
    if (input) targets.add(input[1]);
    const forMatch = /^FOR\s+([A-Za-z_]\w*)\s*=/i.exec(trimmed);
    if (forMatch) targets.add(forMatch[1]);
    if (!/^(IF|WHILE|FOR|FUNCTION|PRINT|OUTPUT|DISPLAY)\b/i.test(trimmed)) {
      const assign = /^([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*(?:=|\+=|-=|\*=|\/=|%=)/.exec(trimmed);
      if (assign) targets.add(assign[1]);
    }
    return targets;
  }
  if (language === 'python') {
    const input = /^([A-Za-z_]\w*)\s*=\s*(?:int|float|str|bool)?\s*\(?\s*input\s*\(/i.exec(trimmed);
    if (input) targets.add(input[1]);
    const forMatch = /^for\s+([A-Za-z_]\w*)\s+in\b/.exec(trimmed);
    if (forMatch) targets.add(forMatch[1]);
    if (!/^(if|elif|while|for|def|class|return|print)\b/.test(trimmed)) {
      const assign = /^([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*(?:=|\+=|-=|\*=|\/=|%=)/.exec(trimmed);
      if (assign) targets.add(assign[1]);
    }
    return targets;
  }
  const scanf = /scanf\s*\(([^;]*)\)/.exec(trimmed);
  if (scanf) {
    for (const address of scanf[1].match(/&\s*([A-Za-z_]\w*)/g) ?? []) {
      targets.add(address.replace(/[&\s]/g, ''));
    }
  }
  const cin = /\b(?:std::)?cin\s*>>\s*([A-Za-z_]\w*)/.exec(trimmed);
  if (cin) targets.add(cin[1]);
  // Function definitions and prototypes are not variable assignments.
  if (
    /^[A-Za-z_][\w\s*&:<>,]*\s+[A-Za-z_]\w*\s*\([^;{}]*\)\s*[;{]?\s*$/.test(trimmed) &&
    !/^(if|for|while|switch|else|do)\b/.test(trimmed)
  ) {
    return targets;
  }
  const forMatch = /^for\s*\(\s*(?:int|long|size_t)?\s*([A-Za-z_]\w*)\s*=/.exec(trimmed);
  if (forMatch) targets.add(forMatch[1]);
  const declaration = /^(?:const\s+)?(?:unsigned\s+|signed\s+|long\s+|short\s+)*(?:int|char|float|double|bool|string|auto|size_t|vector|map|set)\s+(.+?);?\s*$/.exec(trimmed);
  if (declaration) {
    for (const part of splitTopLevel(declaration[1])) {
      const name = /^[*&\s]*([A-Za-z_]\w*)/.exec(part)?.[1];
      if (name) targets.add(name);
    }
  } else if (!/^(if|while|for|switch|return|case|else)\b/.test(trimmed)) {
    const assign = /^([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*(?:=|\+=|-=|\*=|\/=|%=|\+\+|--)/.exec(trimmed);
    if (assign) targets.add(assign[1]);
  }
  return targets;
}

function readIdentifiers(text: string, language: Language): string[] {
  const trimmed = text.trim();
  if (!trimmed || trimmed.startsWith('#')) return [];
  if (language === 'pseudocode') {
    if (/^(START|STOP|BEGIN|END|FUNCTION|ENDFUNCTION)\b/i.test(trimmed)) return [];
  } else if (language === 'python') {
    if (/^(import|from|def|class)\b/.test(trimmed)) return [];
  } else {
    if (/^[A-Za-z_][\w\s*&:<>,]*\s+[A-Za-z_]\w*\s*\([^;{}]*\)\s*\{?\s*$/.test(trimmed) && !/^(if|for|while|switch|else|do)\b/.test(trimmed)) {
      return [];
    }
  }
  const cleaned = stripStringLiterals(trimmed);
  const identifiers: string[] = [];
  const pattern = /[A-Za-z_]\w*/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(cleaned)) !== null) {
    const id = match[0];
    if (RESERVED_LOWER.has(id.toLowerCase())) continue;
    const before = cleaned.slice(0, match.index);
    if (/[.\w]$/.test(before)) continue;
    const after = cleaned.slice(match.index + id.length).trimStart();
    if (after.startsWith('(')) continue;
    identifiers.push(id);
  }
  return identifiers;
}

function reviewUniversal(lines: CodeLine[], language: Language, add: AddFinding): void {
  if (language !== 'pseudocode') {
    for (const line of lines) {
      const condition = conditionOf(line, language);
      if (condition && hasSingleEquals(condition)) {
        add({
          severity: language === 'python' ? 'error' : 'warning',
          line: line.number,
          message: "'=' assigns a value inside a condition; it does not compare. Use '==' to compare.",
          fix: "Use '==' to compare two values.",
          rule: 'logic/assignment-in-condition',
        });
      }
    }
  }
  const exits = hasBreakOrReturn(lines, language);
  for (const line of lines) {
    if (alwaysTrueLoop(line.text, language) && !exits) {
      add({
        severity: 'warning',
        line: line.number,
        message: 'This loop condition is always true and nothing inside can break out of it.',
        fix: 'Add a BREAK when the work is done, or use a condition that can become false.',
        rule: 'logic/infinite-loop',
      });
    }
  }
  for (let i = 0; i < lines.length - 1; i += 1) {
    if (!/^\s*return\b/i.test(lines[i].text)) continue;
    const current = lines[i];
    const next = lines[i + 1];
    if (next.indent < current.indent) continue;
    const nextText = next.text.trim();
    if (/^[}\]\)]/.test(nextText)) continue;
    if (/^(else|elif|endif|else if|endwhile|endfor|endfunction|case|default|catch|finally)\b/i.test(nextText)) continue;
    add({
      severity: 'warning',
      line: next.number,
      message: 'This line can never run because the line above returns.',
      fix: 'Move it before the return, or delete it.',
      rule: 'logic/unreachable-code',
    });
  }
  for (const line of lines) {
    const length = expandTabs(line.raw).length;
    if (length > 100) {
      add({
        severity: 'info',
        line: line.number,
        message: `This line is ${length} characters long, which is hard to read on a projector.`,
        fix: 'Break it into two or three shorter lines.',
        rule: 'style/long-line',
      });
    }
  }
  // Rough undeclared-variable check: a name is read before any assignment.
  const defined = new Set<string>();
  const reported = new Set<string>();
  const ranges = functionRanges(lines, language);
  for (const range of ranges) {
    defined.add(range.name.toLowerCase());
    const defLine = lines[range.start]?.text ?? '';
    const params = /\(([^)]*)\)/.exec(defLine)?.[1] ?? '';
    for (const param of splitTopLevel(params)) {
      const name = /^[*&\s]*([A-Za-z_]\w*)/.exec(param)?.[1];
      if (name) defined.add(name.toLowerCase());
    }
  }
  for (const line of lines) {
    const targets = assignmentTargets(line.text, language);
    for (const id of readIdentifiers(line.text, language)) {
      if (targets.has(id) || reported.has(id) || defined.has(id.toLowerCase())) continue;
      reported.add(id);
      add({
        severity: 'warning',
        line: line.number,
        message: `\`${id}\` is used before it is given a value.`,
        fix: `Read or assign \`${id}\` before this line, or fix the spelling.`,
        rule: 'logic/undeclared-variable',
      });
    }
    for (const target of targets) defined.add(target.toLowerCase());
  }
  // Unused variables: assigned exactly once and never read.
  const loopCounters = new Set<string>();
  for (const line of lines) {
    const text = line.text.trim();
    const counter =
      language === 'pseudocode'
        ? /^FOR\s+([A-Za-z_]\w*)\s*=/i.exec(text)
        : language === 'python'
          ? /^for\s+([A-Za-z_]\w*)\s+in\b/.exec(text)
          : /^for\s*\(\s*(?:int|long|size_t|unsigned)?\s*([A-Za-z_]\w*)\s*=/.exec(text);
    if (counter) loopCounters.add(counter[1]);
  }
  const assigned = new Map<string, number>();
  for (const line of lines) {
    for (const target of assignmentTargets(line.text, language)) {
      if (!assigned.has(target)) assigned.set(target, line.number);
    }
  }
  const counts = new Map<string, number>();
  for (const line of lines) {
    for (const id of readIdentifiers(line.text, language)) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  for (const [name] of assigned) {
    if (name.startsWith('_') || loopCounters.has(name)) continue;
    if ((counts.get(name) ?? 0) > 1) continue;
    const lineNumber = assigned.get(name) ?? 1;
    add({
      severity: 'info',
      line: lineNumber,
      message: `\`${name}\` is assigned but never used.`,
      fix: 'Use it later in the program, or remove the assignment.',
      rule: 'style/unused-variable',
    });
  }
}

function scoreFor(findings: ReviewFinding[]): number {
  let score = 100;
  for (const finding of findings) score -= SEVERITY_WEIGHT[finding.severity];
  return Math.max(0, Math.min(100, score));
}

function verdictFor(score: number): string {
  if (score >= 90) return 'Excellent — this looks ready for the classroom.';
  if (score >= 75) return 'Good work — a few small fixes will make it solid.';
  if (score >= 50) return 'Needs attention — fix the errors before running it.';
  if (score >= 25) return 'Many problems — work through the findings from the top down.';
  return 'Major issues — the program is unlikely to run as written.';
}

export function reviewProgram(source: string, language: Language): CodeReview {
  const lines = analyzeSource(source, language);
  if (!source.trim() || lines.length === 0) {
    return {
      score: 0,
      verdict: 'Nothing to review yet — write a few lines and try again.',
      findings: [
        {
          severity: 'info',
          line: 1,
          message: 'The program is empty, so there is nothing to check or run.',
          fix: 'Start with START and STOP (or a first statement) and build up your solution.',
          rule: 'general/empty-program',
        },
      ],
    };
  }
  const findings: ReviewFinding[] = [];
  const add = makeAdder(findings);
  if (language === 'python') reviewPython(lines, add);
  else if (language === 'pseudocode') reviewPseudocode(lines, add);
  else reviewC(lines, add, language);
  reviewUniversal(lines, language, add);
  findings.sort((a, b) => a.line - b.line || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.rule.localeCompare(b.rule));
  const score = scoreFor(findings);
  return { score, verdict: verdictFor(score), findings };
}

/* ------------------------------------------------------------------ */
/* tutorReply                                                          */
/* ------------------------------------------------------------------ */

type TutorIntent = 'hint' | 'explain' | 'quiz' | 'debug' | 'answer';

function detectIntent(question: string, context: TutorContext): TutorIntent {
  const text = question.toLowerCase();
  if (/\b(quiz|quiz me|test me|practice question|predict|ask me a question)\b/.test(text)) return 'quiz';
  if (
    /\b(debug|bug|error|failing|failure|crash|broken|fix|not working|wrong)\b/.test(text) ||
    (context.error && /\bwhy\b/.test(text)) ||
    (context.output && context.output.length > 0 && /\bwhy\b/.test(text))
  ) {
    return 'debug';
  }
  if (
    /\b(explain|walk me through|describe|what does|what is|meaning)\b/.test(text) ||
    (typeof context.selectedLine === 'number' && /\b(line|this|that)\b/.test(text))
  ) {
    return 'explain';
  }
  if (/\b(hint|help|stuck|start|how do i|how to|where do i|clue|nudge|guide)\b/.test(text)) return 'hint';
  return 'answer';
}

function errorLine(error: string): number | null {
  const patterns = [/line\s+(\d+)/i, /\((\d+):\d+\)/, /:(\d+):\d+/, /\bL(\d+)\b/];
  for (const pattern of patterns) {
    const match = pattern.exec(error);
    if (match) {
      const value = Number(match[1]);
      if (Number.isFinite(value) && value > 0) return value;
    }
  }
  return null;
}

function errorCause(error: string): string {
  const text = error.toLowerCase();
  if (/division by zero|divide by zero|divide by 0|divided by zero|zero division/.test(text)) {
    return 'A division is using zero as the divisor, and division by zero has no defined answer.';
  }
  if (/nameerror|not defined|undefined|undeclared|not declared|unknown variable/.test(text)) {
    return 'A variable is being read before it has ever been given a value, so there is nothing to use.';
  }
  if (/index|range|out of bounds|outofbounds|too short/.test(text)) {
    return 'An index is outside the valid positions of the list. Remember that indices start at 0 for arrays.';
  }
  if (/typeerror|type|string|number expected|cannot convert/.test(text)) {
    return 'A value has the wrong type for this operation, which usually means text met a calculation.';
  }
  if (/timeout|too many steps|infinite|max steps/.test(text)) {
    return 'A loop never reaches its stopping condition, so the program keeps repeating.';
  }
  if (/input|eof|end of input|not enough values/.test(text)) {
    return 'The program asked for more input than the test provided.';
  }
  if (/syntax|unexpected|expected|missing|unterminated/.test(text)) {
    return 'The parser could not read that line. Check the colon, brackets and keyword spelling.';
  }
  return 'The program stopped at that line. Read the message, then check the values going into the statement.';
}

function greetingReply(): TutorReply {
  return {
    kind: 'answer',
    source: 'local',
    text: [
      "Hi! I'm your CodeLab tutor. I work offline and I help you think, rather than handing over finished code.",
      '',
      'Try asking:',
      '• "Give me a hint about this program"',
      '• "Explain line 3"',
      '• "Why is the output wrong?"',
      '• "Quiz me on this code"',
    ].join('\n'),
    followUps: ['Give me a hint', 'Explain this program', 'Why is my output wrong?', 'Quiz me on this program'],
  };
}

function hintFor(question: string, context: TutorContext, lines: CodeLine[], features: Features): TutorReply {
  const lower = question.toLowerCase();
  const isFactorial = /factorial/.test(lower) || /factorial/.test(features.text);
  const isLoop = features.loops > 0 || features.maxLoopDepth > 0;
  let body: string;
  let next: string;
  if (!features.hasStatements) {
    body =
      'Your editor is empty, so the first step is deciding what the program must take in and what it must show.';
    next = 'Write START, one INPUT for each value you need, and one PRINT for the answer — leave the middle empty for now.';
  } else if (isFactorial) {
    body =
      'A factorial needs one value that survives from one pass of the loop to the next. Before touching the code, say out loud what that value should be before the loop starts and what should happen to it on every pass.';
    next = 'Trace n = 4 on paper: write the running value after each pass and compare it with the known answer 24. Then look at your loop and see which line changes that value.';
  } else if (features.hasIf && !isLoop && /condition|if|else|compare|decision/.test(lower)) {
    body =
      'A conditional is only as good as its condition. Read it as an English sentence and ask whether the true branch is really the case you want there.';
    next = 'Pick two concrete numbers that should take different paths, run the condition in your head for each, and check that the program agrees.';
  } else if (isLoop) {
    body =
      'You already have the repetition in place, so the useful question is what changes on each pass. If nothing changes, the loop can never finish.';
    next = 'Put a temporary PRINT inside the loop that shows the counter and the running value, then compare the values with what you expected by hand.';
  } else {
    body =
      'Start by splitting the problem into three parts: the values you need before the work, the work itself, and the value you print at the end.';
    next = 'Choose one small example and write the expected output by hand. That example becomes the target your code has to match.';
  }
  return {
    kind: 'hint',
    source: 'local',
    text: `Here is a nudge rather than the finished answer.\n\n${body}\n\nNext step: ${next}`,
    followUps: [
      'What should happen on the first pass?',
      'How do I know when to stop?',
      'Can you explain this line?',
      'Quiz me on this code',
    ],
  };
}

function explainFocusLine(lineNumber: number, lines: CodeLine[], language: Language): TutorReply | null {
  const focus = lines.find((line) => line.number === lineNumber);
  if (!focus) return null;
  const description = describeLine(focus, language);
  const role = /^(FOR|WHILE)\b/i.test(focus.text) || /^(for|while)\b/.test(focus.text) || /^(for|while)\s*\(/.test(focus.text)
    ? 'This is a loop header, so it decides whether the block repeats and when the repetition ends.'
    : /^(IF|ELSE\s+IF)\b/i.test(focus.text) || /^(if|elif)\b/.test(focus.text) || /^(if|else\s+if)\s*\(/.test(focus.text)
      ? 'This is a condition, so only one branch below it will run.'
      : /^(INPUT|READ)\b/i.test(focus.text) || /input\s*\(/.test(focus.text) || /scanf|cin\s*>>/.test(focus.text)
        ? 'This line waits for the user, so everything after it depends on what they type.'
        : /^(PRINT|OUTPUT|DISPLAY)\b/i.test(focus.text) || /print\s*\(/.test(focus.text) || /printf|cout\s*<</.test(focus.text)
          ? 'This line produces output, so it is the quickest place to confirm what the program actually computed.'
          : 'This is an ordinary statement that changes the state the rest of the program relies on.';
  return {
    kind: 'explain',
    source: 'local',
    text: `Line ${lineNumber}: \`${focus.text.trim()}\`\n\nIt ${description}\n\n${role}\n\nAsk yourself: what must be true before this line runs, and what is different afterwards?`,
    followUps: [
      `What is the value after line ${lineNumber}?`,
      'Trace the previous line for me',
      'Give me a hint about this program',
      `Quiz me on line ${lineNumber}`,
    ],
  };
}

function debugReply(context: TutorContext, lines: CodeLine[], language: Language): TutorReply {
  const error = (context.error ?? '').trim();
  if (error) {
    const detected = errorLine(error) ?? context.selectedLine ?? null;
    const focus = detected === null ? undefined : lines.find((line) => line.number === detected);
    const parts: string[] = [];
    parts.push(`The error says: ${error.length > 240 ? `${error.slice(0, 237)}...` : error}`);
    parts.push('');
    if (detected !== null) {
      parts.push(
        focus
          ? `It points at line ${detected}: \`${focus.text.trim()}\`. ${errorCause(error)}`
          : `It points at line ${detected}, which is not in the current code — the editor may have changed since it ran. ${errorCause(error)}`,
      );
    } else {
      parts.push(`No line number is visible, so find the statement the message describes. ${errorCause(error)}`);
    }
    if (focus) {
      parts.push('');
      parts.push(`In this line, ${describeLine(focus, language)}`);
    }
    parts.push('');
    parts.push("I'm working from the message and your code only — I have not run it. Check the values on that line with a temporary PRINT, then compare them with what you expected.");
    return {
      kind: 'debug',
      source: 'local',
      text: parts.join('\n'),
      followUps: [
        'What value should that line receive?',
        'How do I print a variable while debugging?',
        'Explain the line above it',
        'Give me a hint without the answer',
      ],
    };
  }
  if (context.output && context.output.length > 0) {
    const printed = context.output.slice(-3).join(' | ');
    const outputLine = [...lines].reverse().find((line) => isOutputLine(line.text, language));
    const parts: string[] = [];
    parts.push(`Your program printed: ${printed}`);
    parts.push('');
    if (outputLine) {
      parts.push(
        `The visible value comes from line ${outputLine.number}: \`${outputLine.text.trim()}\`. To see why it is what it is, trace backwards: which variable does that line show, and which earlier line last changed that variable?`,
      );
    } else {
      parts.push('Trace backwards from the output to the line that produced it, then to the values that line used.');
    }
    parts.push('');
    parts.push('Write the value of each variable after every line on paper, then compare your table with the printed output. The first line where they disagree is the bug.');
    return {
      kind: 'debug',
      source: 'local',
      text: parts.join('\n'),
      followUps: [
        'Explain the line that prints this',
        'What should the value be?',
        'Give me a hint',
        'Quiz me on tracing this program',
      ],
    };
  }
  const review = reviewProgram(context.source, language);
  const first = review.findings.find((finding) => finding.severity !== 'info') ?? review.findings[0];
  const parts: string[] = [];
  parts.push('There is no error message to read, so start with a static check of the code.');
  if (first) {
    parts.push('');
    parts.push(`Line ${first.line}: ${first.message} ${first.fix}`);
  }
  parts.push('');
  parts.push('Then add one PRINT partway through the program and compare the value with your paper trace. Finding the first line where they disagree is faster than reading the whole program.');
  return {
    kind: 'debug',
    source: 'local',
    text: parts.join('\n'),
    followUps: ['Explain the first finding', 'How do I trace a loop?', 'Give me a hint', 'Quiz me on this code'],
  };
}

function quizReply(lines: CodeLine[], language: Language): TutorReply {
  let candidate: { line: CodeLine; variable: string; expression: string; value: number } | null = null;
  for (const line of lines) {
    const match = /^([A-Za-z_]\w*)\s*=\s*(.+?)\s*;?\s*$/.exec(line.text.trim());
    if (!match) continue;
    if (/input|print|scanf|cout|\[|\]/.test(match[2])) continue;
    const value = evaluateSimpleArithmetic(match[2]);
    if (value === null) continue;
    candidate = { line, variable: match[1], expression: match[2], value };
    break;
  }
  if (candidate) {
    return {
      kind: 'quiz',
      source: 'local',
      text: `Predict the output, without running anything.\n\nLine ${candidate.line.number}: \`${candidate.line.text.trim()}\`\n\nAfter that line runs, what value does \`${candidate.variable}\` hold? Work it out on paper first, then check by running the program.`,
      followUps: [
        'What if the numbers were different?',
        'Explain how you would calculate it',
        'Quiz me on another line',
        'Give me a hint',
      ],
    };
  }
  const loopLine = lines.find((line) => /^(FOR|WHILE)\b/i.test(line.text.trim()) || /^(for|while)\b/.test(line.text.trim()) || /^(for|while)\s*\(/.test(line.text.trim()));
  if (loopLine) {
    return {
      kind: 'quiz',
      source: 'local',
      text: `Predict the output, without running anything.\n\nLine ${loopLine.number}: \`${loopLine.text.trim()}\`\n\nHow many times does the body run, and what is printed on the last pass? Write the sequence on paper before you run the program.`,
      followUps: ['How do I count loop passes?', 'Show me the first two passes', 'Quiz me on another line', 'Give me a hint'],
    };
  }
  return {
    kind: 'quiz',
    source: 'local',
    text: 'Predict the output, without running anything.\n\nIf you typed the values 3 and 4 when this program runs, what would it print, and which line decides that? Write your answer down before checking.',
    followUps: ['How should I trace it?', 'Explain the output line', 'Quiz me on another line', 'Give me a hint'],
  };
}

function answerReply(question: string, context: TutorContext, lines: CodeLine[], features: Features, language: Language): TutorReply {
  const lower = question.toLowerCase();
  const explanation = explainProgram(context.source, language);
  if (!features.hasStatements) {
    if (/variable|assignment/.test(lower)) {
      return {
        kind: 'answer',
        source: 'local',
        text: 'A variable is a named box in memory. Assignment puts a value in the box; reading the name takes it out again. In pseudocode you write `total = 0` to store zero in `total`, and later `total = total + 5` to replace it with a bigger value.\n\nThe right side is calculated first, so the old value is read before the new one is stored.',
        followUps: ['Give me an example', 'What is a data type?', 'Quiz me on variables', 'Explain assignment again'],
      };
    }
    if (/loop|repeat|iteration/.test(lower)) {
      return {
        kind: 'answer',
        source: 'local',
        text: 'A loop repeats a block. A FOR loop is best when you know the number of passes; a WHILE loop is best when you repeat until a condition becomes false. Something inside a WHILE loop must change the condition, or it runs forever.',
        followUps: ['Show a FOR loop', 'Show a WHILE loop', 'How do I avoid infinite loops?', 'Quiz me on loops'],
      };
    }
    return greetingReply();
  }
  const focus = context.selectedLine === undefined ? undefined : lines.find((line) => line.number === context.selectedLine);
  if (focus) {
    return explainFocusLine(focus.number, lines, language) ?? greetingReply();
  }
  if (/loop|repeat/.test(lower)) {
    return {
      kind: 'answer',
      source: 'local',
      text: explanation.summary,
      followUps: ['Explain the loop line', 'How many times does it run?', 'Give me a hint', 'Quiz me on this program'],
    };
  }
  const firstSteps = explanation.steps.slice(0, 3).map((step) => `Line ${step.line}: ${step.text}`).join('\n');
  return {
    kind: 'answer',
    source: 'local',
    text: `Here is the short version: ${explanation.summary}\n\n${firstSteps}\n\nSelect a line and ask "explain line N" if you want the detail for one statement.`,
    followUps: ['Explain line by line', 'Give me a hint', 'Quiz me on this program', 'Why might the output be wrong?'],
  };
}

export function tutorReply(question: string, context: TutorContext): TutorReply {
  const source = context?.source ?? '';
  const language = context?.language ?? 'pseudocode';
  const trimmed = (question ?? '').trim();
  if (!trimmed) return greetingReply();
  const lines = analyzeSource(source, language);
  const features = buildFeatures(source, language, lines);
  const intent = detectIntent(trimmed, context);
  if (intent === 'debug' || (context.error && (intent === 'hint' || intent === 'answer'))) {
    return debugReply(context, lines, language);
  }
  if (intent === 'quiz') return quizReply(lines, language);
  if (intent === 'hint') return hintFor(trimmed, context, lines, features);
  if (intent === 'explain') {
    if (!features.hasStatements && !context.selectedLine) {
      return answerReply(trimmed, context, lines, features, language);
    }
    const explicitLine = /line\s+(\d+)/i.exec(trimmed)?.[1];
    const lineNumber = explicitLine ? Number(explicitLine) : context.selectedLine;
    if (lineNumber !== undefined && Number.isFinite(lineNumber)) {
      const focused = explainFocusLine(lineNumber, lines, language);
      if (focused) return focused;
    }
    const explanation = explainProgram(source, language);
    return {
      kind: 'explain',
      source: 'local',
      text: `${explanation.title}\n\n${explanation.summary}\n\n${explanation.steps
        .slice(0, 4)
        .map((step) => `Line ${step.line}: ${step.text}`)
        .join('\n')}`,
      followUps: ['Explain line 1', 'Give me a hint', 'Quiz me on this program', 'What is the time complexity?'],
    };
  }
  return answerReply(trimmed, context, lines, features, language);
}

/* ------------------------------------------------------------------ */
/* generateProgram                                                     */
/* ------------------------------------------------------------------ */

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
};

function promptNumbers(question: string): number[] {
  const numbers: number[] = [];
  const pattern = /\b(\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(question)) !== null) {
    const raw = match[1].toLowerCase();
    const value = /^\d+$/.test(raw) ? Number(raw) : NUMBER_WORDS[raw];
    if (Number.isFinite(value)) numbers.push(value);
  }
  return numbers;
}

function pad(lines: string[]): string {
  return lines.join('\n');
}

interface Draft {
  title: string;
  explanation: string;
  code: string;
  confidence: number;
  assumptions: string[];
}

interface PromptContext {
  numbers: number[];
  question: string;
}

interface PromptPattern {
  id: string;
  matches: (question: string) => boolean;
  build: (context: PromptContext) => Draft;
}

const PROMPT_PATTERNS: PromptPattern[] = [
  {
    id: 'fizzbuzz',
    matches: (q) => /fizz\s*buzz/i.test(q),
    build: ({ numbers }) => {
      const limit = numbers.length > 0 ? numbers[numbers.length - 1] : 15;
      return {
        title: `FizzBuzz up to ${limit}`,
        explanation: `The program counts from 1 to ${limit} and replaces multiples of 3 with Fizz, multiples of 5 with Buzz and multiples of both with FizzBuzz. Testing the combined case first is what makes the output correct. The loop prints exactly one value per pass.`,
        code: pad([
          'START',
          `  FOR i = 1 TO ${limit}`,
          '    IF i % 15 = 0 THEN',
          '      PRINT "FizzBuzz"',
          '    ELSE IF i % 3 = 0 THEN',
          '      PRINT "Fizz"',
          '    ELSE IF i % 5 = 0 THEN',
          '      PRINT "Buzz"',
          '    ELSE',
          '      PRINT i',
          '    ENDIF',
          '  ENDFOR',
          'STOP',
        ]),
        confidence: 0.93,
        assumptions: [`Assumed the count runs from 1 to ${limit}.`, 'Assumed the combined 3 and 5 case should print FizzBuzz.'],
      };
    },
  },
  {
    id: 'factorial',
    matches: (q) => /factorial|\bfact\b|n\s*!/i.test(q),
    build: ({ numbers }) => {
      const n = numbers[0];
      const hasValue = typeof n === 'number' && n >= 0;
      return {
        title: 'Factorial of a number',
        explanation:
          'The program multiplies every whole number from 1 up to n to build the factorial. A FOR loop supplies the counter while an accumulator keeps the running product between passes. The final value is printed when the loop ends.',
        code: hasValue
          ? pad(['START', `  n = ${n}`, '  result = 1', '  FOR i = 1 TO n', '    result = result * i', '  ENDFOR', '  PRINT "Factorial is", result', 'STOP'])
          : pad(['START', '  INPUT n', '  result = 1', '  FOR i = 1 TO n', '    result = result * i', '  ENDFOR', '  PRINT "Factorial is", result', 'STOP']),
        confidence: hasValue ? 0.96 : 0.94,
        assumptions: hasValue
          ? [`Used n = ${n} from your request as the value to compute.`, 'Assumed n is a non-negative whole number.']
          : ['Assumed the user types a non-negative whole number n when prompted.', '0! is handled by the loop and prints 1.'],
      };
    },
  },
  {
    id: 'fibonacci',
    matches: (q) => /fibonacci|\bfib\b/i.test(q),
    build: ({ numbers }) => {
      const n = numbers[0];
      const hasValue = typeof n === 'number' && n > 0;
      return {
        title: 'Fibonacci sequence',
        explanation:
          'The program prints the first n Fibonacci numbers. It keeps the two most recent values and slides the pair forward on every pass, so no list is needed. The FOR loop controls how many terms are printed.',
        code: hasValue
          ? pad([
              'START',
              `  n = ${n}`,
              '  a = 0',
              '  b = 1',
              '  FOR i = 1 TO n',
              '    PRINT a',
              '    temp = a + b',
              '    a = b',
              '    b = temp',
              '  ENDFOR',
              'STOP',
            ])
          : pad([
              'START',
              '  INPUT n',
              '  a = 0',
              '  b = 1',
              '  FOR i = 1 TO n',
              '    PRINT a',
              '    temp = a + b',
              '    a = b',
              '    b = temp',
              '  ENDFOR',
              'STOP',
            ]),
        confidence: hasValue ? 0.95 : 0.92,
        assumptions: hasValue
          ? [`Assumed you want the first ${n} terms, starting at 0.`]
          : ['Assumed the user types how many terms to print.', 'Assumed the sequence starts at 0, then 1.'],
      };
    },
  },
  {
    id: 'prime',
    matches: (q) => /\bprime\b/i.test(q),
    build: ({ numbers }) => {
      const n = numbers[0];
      const hasValue = typeof n === 'number' && n > 0;
      return {
        title: 'Prime number check',
        explanation:
          'The program tests whether n is prime by trying every divisor from 2 up to n - 1. A flag starts as TRUE and becomes FALSE as soon as a factor is found. The final IF prints the verdict.',
        code: pad([
          'START',
          ...(hasValue ? [`  n = ${n}`] : ['  INPUT n']),
          '  isPrime = TRUE',
          '  IF n < 2 THEN',
          '    isPrime = FALSE',
          '  ELSE',
          '    FOR i = 2 TO n - 1',
          '      IF n % i = 0 THEN',
          '        isPrime = FALSE',
          '      ENDIF',
          '    ENDFOR',
          '  ENDIF',
          '  IF isPrime THEN',
          '    PRINT n, "is prime"',
          '  ELSE',
          '    PRINT n, "is not prime"',
          '  ENDIF',
          'STOP',
        ]),
        confidence: hasValue ? 0.95 : 0.91,
        assumptions: hasValue
          ? [`Used n = ${n} from your request as the number to test.`]
          : ['Assumed the user types a positive whole number to test.', '1, 0 and negative values are treated as not prime.'],
      };
    },
  },
  {
    id: 'sorting',
    matches: (q) => /\bsort\b|bubble\s*sort/i.test(q),
    build: () => ({
      title: 'Bubble sort',
      explanation:
        'The program sorts a small list by comparing neighbours and swapping them when they are out of order. Each pass pushes the largest remaining value to the end, so later passes can stop earlier. Nested loops make it a clear but slow O(n²) algorithm.',
      code: pad([
        'START',
        '  numbers = [5, 2, 9, 1, 6]',
        '  n = 5',
        '  FOR i = 1 TO n - 1',
        '    FOR j = 0 TO n - i - 1',
        '      IF numbers[j] > numbers[j + 1] THEN',
        '        temp = numbers[j]',
        '        numbers[j] = numbers[j + 1]',
        '        numbers[j + 1] = temp',
        '      ENDIF',
        '    ENDFOR',
        '  ENDFOR',
        '  PRINT "Sorted:", numbers',
        'STOP',
      ]),
      confidence: 0.86,
      assumptions: [
        'Assumed a hard-coded list of five numbers so the algorithm is the focus.',
        'Assumed 0-based indexing, which is what CodeLab arrays use.',
      ],
    }),
  },
  {
    id: 'multiplication-square',
    matches: (q) => /multiplication\s+square|times\s+square|square\s+table|n\s*[x×]\s*n/i.test(q),
    build: ({ numbers }) => {
      const n = numbers[0] ?? 5;
      return {
        title: `Multiplication square to ${n}`,
        explanation:
          'The program prints a multiplication grid from 1 to n. Two nested FOR loops pair every row with every column, so the inner PRINT runs n² times. This is the classic example of quadratic time.',
        code: pad([
          'START',
          `  n = ${n}`,
          '  FOR i = 1 TO n',
          '    FOR j = 1 TO n',
          '      PRINT i * j',
          '    ENDFOR',
          '  ENDFOR',
          'STOP',
        ]),
        confidence: 0.9,
        assumptions: [`Assumed the grid is ${n} by ${n}, starting at 1.`],
      };
    },
  },
  {
    id: 'times-table',
    matches: (q) => /times\s*table|multiplication\s*table|\btable\s+of\b|\btables\b/i.test(q),
    build: ({ numbers }) => {
      const multiplicand = numbers[0] ?? 7;
      const limit = numbers.length > 1 ? numbers[1] : 12;
      return {
        title: `Times table of ${multiplicand}`,
        explanation: `The program prints the ${multiplicand} times table from 1 to ${limit}. A FOR loop supplies the multiplier and a single PRINT shows the whole equation on one line. No input is needed because the table size is fixed in the code.`,
        code: pad([
          'START',
          `  n = ${multiplicand}`,
          `  FOR i = 1 TO ${limit}`,
          '    PRINT n, " x", i, " =", n * i',
          '  ENDFOR',
          'STOP',
        ]),
        confidence: 0.94,
        assumptions: [`Assumed the table of ${multiplicand} runs from 1 to ${limit}.`],
      };
    },
  },
  {
    id: 'average',
    matches: (q) => /\baverage\b|\bmean\b/i.test(q),
    build: ({ numbers }) => {
      const count = numbers[0];
      const fixed = typeof count === 'number' && count > 0;
      return {
        title: 'Average of numbers',
        explanation:
          'The program reads a set of numbers, adds them into a running total and divides by how many there were. Reading the values inside the loop keeps the code short for any amount of data. The average is printed at the end.',
        code: fixed
          ? pad([
              'START',
              `  n = ${count}`,
              '  total = 0',
              '  FOR i = 1 TO n',
              '    INPUT value',
              '    total = total + value',
              '  ENDFOR',
              '  average = total / n',
              '  PRINT "Average is", average',
              'STOP',
            ])
          : pad([
              'START',
              '  INPUT n',
              '  total = 0',
              '  FOR i = 1 TO n',
              '    INPUT value',
              '    total = total + value',
              '  ENDFOR',
              '  average = total / n',
              '  PRINT "Average is", average',
              'STOP',
            ]),
        confidence: fixed ? 0.93 : 0.91,
        assumptions: fixed
          ? [`Assumed exactly ${count} numbers are entered.`, 'Assumed the numbers are real values, not just integers.']
          : ['Assumed the user first types how many numbers follow.', 'Assumed the numbers are real values, not just integers.'],
      };
    },
  },
  {
    id: 'sum-to-n',
    matches: (q) => /sum\b[^.]*\b(first|1\s*(?:to|through|-)|up to|to\s+n)\b|\bsum of (?:the )?first\b|sum from 1|add (?:all )?(?:the )?(?:numbers|integers) from 1/i.test(q),
    build: ({ numbers }) => {
      const n = numbers.find((value) => value > 1);
      const hasValue = typeof n === 'number';
      return {
        title: 'Sum from 1 to n',
        explanation:
          'The program adds every whole number from 1 up to n. A FOR loop visits each value and adds it into an accumulator, so the total is ready when the loop ends. Only two variables are needed, no matter how large n is.',
        code: hasValue
          ? pad(['START', `  n = ${n}`, '  total = 0', '  FOR i = 1 TO n', '    total = total + i', '  ENDFOR', '  PRINT "Sum is", total', 'STOP'])
          : pad(['START', '  INPUT n', '  total = 0', '  FOR i = 1 TO n', '    total = total + i', '  ENDFOR', '  PRINT "Sum is", total', 'STOP']),
        confidence: 0.92,
        assumptions: hasValue
          ? [`Assumed the sum stops at ${n}.`, 'Assumed n is at least 1.']
          : ['Assumed the user types n when prompted.', 'Assumed n is at least 1.'],
      };
    },
  },
  {
    id: 'even-odd',
    matches: (q) => /\beven\b|\bodd\b|parity/i.test(q),
    build: () => ({
      title: 'Even or odd',
      explanation:
        'The program reads one whole number and checks its remainder when divided by 2. A remainder of zero means the number is even; anything else means it is odd. The IF/ELSE block prints exactly one of the two messages.',
      code: pad([
        'START',
        '  INPUT number',
        '  IF number % 2 = 0 THEN',
        '    PRINT number, "is even"',
        '  ELSE',
        '    PRINT number, "is odd"',
        '  ENDIF',
        'STOP',
      ]),
      confidence: 0.95,
      assumptions: ['Assumed the user types a whole number.', 'Negative odd numbers still give a non-zero remainder.'],
    }),
  },
  {
    id: 'countdown',
    matches: (q) => /countdown|count\s*down|blast\s*off|liftoff|lift\s*off|rocket/i.test(q),
    build: ({ numbers }) => {
      const start = numbers[0] ?? 10;
      return {
        title: `Countdown from ${start}`,
        explanation: `The program counts down from ${start} to 1 and then prints a liftoff message. A WHILE loop repeats while the counter is above zero, and the body reduces the counter each pass so the loop can finish.`,
        code: pad([
          'START',
          `  count = ${start}`,
          '  WHILE count > 0 DO',
          '    PRINT count',
          '    count = count - 1',
          '  ENDWHILE',
          '  PRINT "Liftoff!"',
          'STOP',
        ]),
        confidence: 0.94,
        assumptions: [`Assumed the countdown starts at ${start}.`],
      };
    },
  },
  {
    id: 'largest',
    matches: (q) => /\blargest\b|\bbiggest\b|\bgreatest\b|\bmaximum\b|\bmax\b/i.test(q),
    build: ({ numbers, question }) => {
      let count = 3;
      if (/\btwo\b/i.test(question)) count = 2;
      else if (/\bthree\b/i.test(question)) count = 3;
      else if (numbers.length > 0 && numbers[0] >= 2 && numbers[0] <= 5) count = numbers[0];
      const names = ['a', 'b', 'c', 'd', 'e'].slice(0, count);
      const inputs = names.map((name) => `  INPUT ${name}`);
      const lines = ['START', ...inputs];
      if (count === 2) {
        lines.push('  IF a >= b THEN', '    PRINT "Largest is", a', '  ELSE', '    PRINT "Largest is", b', '  ENDIF');
      } else {
        // An ELSE IF ladder: each candidate must beat every remaining one.
        const beatsRemaining = (index: number): string =>
          names
            .slice(index + 1)
            .map((other) => `${names[index]} >= ${other}`)
            .join(' AND ');
        lines.push(`  IF ${beatsRemaining(0)} THEN`, `    PRINT "Largest is", ${names[0]}`);
        for (let index = 1; index < names.length - 1; index += 1) {
          lines.push(`  ELSE IF ${beatsRemaining(index)} THEN`, `    PRINT "Largest is", ${names[index]}`);
        }
        lines.push('  ELSE', `    PRINT "Largest is", ${names[names.length - 1]}`, '  ENDIF');
      }
      lines.push('STOP');
      return {
        title: count === 2 ? 'Largest of two numbers' : `Largest of ${count} numbers`,
        explanation:
          'The program reads several numbers and compares them with nested conditions. The first branch that can be true prints the largest value, and the final ELSE handles the remaining case. Using >= keeps ties working correctly.',
        code: pad(lines),
        confidence: 0.91,
        assumptions: [`Assumed ${count} values are entered.`, 'Assumed ties should print the shared largest value.'],
      };
    },
  },
  {
    id: 'smallest',
    matches: (q) => /\bsmallest\b|\bminimum\b|\bmin\b|\bleast\b/i.test(q),
    build: ({ numbers, question }) => {
      let count = 3;
      if (/\btwo\b/i.test(question)) count = 2;
      else if (numbers.length > 0 && numbers[0] >= 2 && numbers[0] <= 5) count = numbers[0];
      const names = ['a', 'b', 'c', 'd', 'e'].slice(0, count);
      const lines = ['START', ...names.map((name) => `  INPUT ${name}`)];
      if (count === 2) {
        lines.push('  IF a <= b THEN', '    PRINT "Smallest is", a', '  ELSE', '    PRINT "Smallest is", b', '  ENDIF');
      } else {
        const beatsRemaining = (index: number): string =>
          names
            .slice(index + 1)
            .map((other) => `${names[index]} <= ${other}`)
            .join(' AND ');
        lines.push(`  IF ${beatsRemaining(0)} THEN`, `    PRINT "Smallest is", ${names[0]}`);
        for (let index = 1; index < names.length - 1; index += 1) {
          lines.push(`  ELSE IF ${beatsRemaining(index)} THEN`, `    PRINT "Smallest is", ${names[index]}`);
        }
        lines.push('  ELSE', `    PRINT "Smallest is", ${names[names.length - 1]}`, '  ENDIF');
      }
      lines.push('STOP');
      return {
        title: count === 2 ? 'Smallest of two numbers' : `Smallest of ${count} numbers`,
        explanation:
          'The program reads several numbers and keeps the smallest one through a chain of comparisons. Each branch removes one candidate until only the smallest remains. The final ELSE catches the last possibility.',
        code: pad(lines),
        confidence: 0.9,
        assumptions: [`Assumed ${count} values are entered.`, 'Assumed ties should print the shared smallest value.'],
      };
    },
  },
  {
    id: 'reverse',
    matches: (q) => /\breverse\b|\bpalindrome\b/i.test(q),
    build: ({ question }) => {
      const numeric = /\b(number|integer|digit)\b/i.test(question);
      return {
        title: numeric ? 'Reverse a number' : 'Reverse a string',
        explanation: numeric
          ? 'The program reads a value, treats its digits as characters and builds the reversed text one character at a time. A loop walks from the end of the text back to the start, appending each character to the result. The reversed value is printed at the end.'
          : 'The program reads text and builds a reversed copy character by character. The loop starts at the last character and works backwards, appending each one to the result. The reversed string is printed at the end.',
        code: pad([
          'START',
          '  text = ""',
          '  INPUT text',
          '  reversed = ""',
          '  i = len(text)',
          '  WHILE i > 0 DO',
          '    reversed = reversed + text[i - 1]',
          '    i = i - 1',
          '  ENDWHILE',
          '  PRINT "Reversed:", reversed',
          'STOP',
        ]),
        confidence: 0.82,
        assumptions: [
          'Assumed len(text) returns the number of characters.',
          'Assumed string characters are indexed from 0, matching CodeLab arrays.',
        ],
      };
    },
  },
  {
    id: 'grade',
    matches: (q) => /\bgrade\b|grading|score\s*band|\bmarks\b/i.test(q),
    build: () => ({
      title: 'Grade calculator',
      explanation:
        'The program reads a score and maps it to a letter grade with a chain of conditions. Each ELSE IF is only checked when the previous condition was false, so exactly one grade prints. Change the thresholds to match your school’s marking scheme.',
      code: pad([
        'START',
        '  INPUT score',
        '  IF score >= 90 THEN',
        '    PRINT "Grade A"',
        '  ELSE IF score >= 80 THEN',
        '    PRINT "Grade B"',
        '  ELSE IF score >= 70 THEN',
        '    PRINT "Grade C"',
        '  ELSE IF score >= 60 THEN',
        '    PRINT "Grade D"',
        '  ELSE',
        '    PRINT "Grade F"',
        '  ENDIF',
        'STOP',
      ]),
      confidence: 0.92,
      assumptions: ['Assumed the bands are 90/80/70/60 for A/B/C/D and below 60 for F.'],
    }),
  },
  {
    id: 'temperature',
    matches: (q) => /temperature|celsius|fahrenheit|kelvin|convert/i.test(q),
    build: ({ question }) => {
      const toCelsius = /fahrenheit\s*(?:to|into|->)\s*celsius|f\s*to\s*c/i.test(question);
      return {
        title: toCelsius ? 'Fahrenheit to Celsius' : 'Celsius to Fahrenheit',
        explanation: toCelsius
          ? 'The program reads a temperature in Fahrenheit and applies the conversion formula. The arithmetic is evaluated left to right with the subtraction grouped first. The result is printed with a short label.'
          : 'The program reads a temperature in Celsius and applies the conversion formula. Multiplication and division happen before the addition, so no brackets are needed. The result is printed with a short label.',
        code: toCelsius
          ? pad([
              'START',
              '  INPUT fahrenheit',
              '  celsius = (fahrenheit - 32) * 5 / 9',
              '  PRINT "Celsius:", celsius',
              'STOP',
            ])
          : pad(['START', '  INPUT celsius', '  fahrenheit = celsius * 9 / 5 + 32', '  PRINT "Fahrenheit:", fahrenheit', 'STOP']),
        confidence: 0.93,
        assumptions: [toCelsius ? 'Assumed conversion from Fahrenheit to Celsius.' : 'Assumed conversion from Celsius to Fahrenheit.'],
      };
    },
  },
  {
    id: 'swap',
    matches: (q) => /\bswap\b|\bexchange\b/i.test(q),
    build: () => ({
      title: 'Swapping two variables',
      explanation:
        'The program reads two values and swaps them using a temporary variable. The temporary keeps the first value alive while the first variable is overwritten. Both values are printed before and after so the change is visible.',
      code: pad([
        'START',
        '  INPUT a',
        '  INPUT b',
        '  PRINT "Before:", a, b',
        '  temp = a',
        '  a = b',
        '  b = temp',
        '  PRINT "After:", a, b',
        'STOP',
      ]),
      confidence: 0.94,
      assumptions: ['Assumed both values are numbers, but the swap works for text too.'],
    }),
  },
  {
    id: 'password',
    matches: (q) => /password|passcode|login|credential/i.test(q),
    build: () => ({
      title: 'Password check',
      explanation:
        'The program compares a typed guess with a stored password and allows at most three attempts. A WHILE loop keeps asking while the guess is wrong and the attempt count is low. The final IF prints whether access is granted.',
      code: pad([
        'START',
        '  password = "secret"',
        '  attempts = 0',
        '  guess = ""',
        '  INPUT guess',
        '  WHILE guess != password AND attempts < 3 DO',
        '    PRINT "Wrong password"',
        '    attempts = attempts + 1',
        '    INPUT guess',
        '  ENDWHILE',
        '  IF guess = password THEN',
        '    PRINT "Access granted"',
        '  ELSE',
        '    PRINT "Access denied"',
        '  ENDIF',
        'STOP',
      ]),
      confidence: 0.89,
      assumptions: ['Assumed the stored password is "secret".', 'Assumed three attempts are allowed before access is denied.'],
    }),
  },
  {
    id: 'atm',
    matches: (q) => /\batm\b|\bmenu\b|\bbank\b|withdraw|\bbalance\b/i.test(q),
    build: () => ({
      title: 'ATM menu',
      explanation:
        'The program shows a tiny menu and reads the user’s choice. A condition chain handles checking the balance and withdrawing money, with a final ELSE for invalid choices. The balance is updated before it is printed.',
      code: pad([
        'START',
        '  balance = 100',
        '  PRINT "1 - Check balance"',
        '  PRINT "2 - Withdraw"',
        '  INPUT choice',
        '  IF choice = 1 THEN',
        '    PRINT "Balance:", balance',
        '  ELSE IF choice = 2 THEN',
        '    INPUT amount',
        '    balance = balance - amount',
        '    PRINT "New balance:", balance',
        '  ELSE',
        '    PRINT "Invalid choice"',
        '  ENDIF',
        'STOP',
      ]),
      confidence: 0.86,
      assumptions: ['Assumed a starting balance of 100.', 'Assumed withdrawals are not checked against the balance.'],
    }),
  },
  {
    id: 'area',
    matches: (q) => /\barea\b|\bcircle\b|\bradius\b|\bperimeter\b|\brectangle\b|\btriangle\b/i.test(q),
    build: () => ({
      title: 'Area of a circle',
      explanation:
        'The program reads a radius and applies the area formula πr². The multiplication is written twice rather than using a power operator, so it works in every dialect. The result is printed with a label.',
      code: pad(['START', '  INPUT radius', '  area = 3.14159 * radius * radius', '  PRINT "Area is", area', 'STOP']),
      confidence: 0.9,
      assumptions: ['Assumed a circle and π ≈ 3.14159.'],
    }),
  },
  {
    id: 'product',
    matches: (q) => /\bproduct\b|\bmultiply\b|\bmultiplication\b|\btimes\b/i.test(q),
    build: (context) => {
      let count = 2;
      if (/\bthree\b/i.test(context.question)) count = 3;
      else if (context.numbers.length > 0 && context.numbers[0] >= 2 && context.numbers[0] <= 5) count = context.numbers[0];
      const names = ['a', 'b', 'c', 'd', 'e'].slice(0, count);
      return {
        title: count === 2 ? 'Product of two numbers' : `Product of ${count} numbers`,
        explanation:
          'The program reads the values and multiplies them in a single expression. Storing the product in its own variable makes the PRINT line easy to read. It needs no loops because the number of values is fixed.',
        code: pad([
          'START',
          ...names.map((name) => `  INPUT ${name}`),
          `  product = ${names.join(' * ')}`,
          '  PRINT "Product is", product',
          'STOP',
        ]),
        confidence: 0.9,
        assumptions: [`Assumed ${count} values are entered.`],
      };
    },
  },
  {
    id: 'sum',
    matches: (q) => /\bsum\b|\badd\b|\baddition\b|\btotal\b|\bplus\b/i.test(q),
    build: (context) => {
      let count = 2;
      if (/\bthree\b/i.test(context.question)) count = 3;
      else if (/\bfour\b/i.test(context.question)) count = 4;
      else if (context.numbers.length > 0 && context.numbers[0] >= 2 && context.numbers[0] <= 5) count = context.numbers[0];
      const names = ['a', 'b', 'c', 'd', 'e'].slice(0, count);
      return {
        title: count === 2 ? 'Sum of two numbers' : `Sum of ${count} numbers`,
        explanation:
          'The program reads each value, adds them together and stores the result in a total. The PRINT at the end shows the answer with a short label. There is no loop because the number of values is fixed.',
        code: pad([
          'START',
          ...names.map((name) => `  INPUT ${name}`),
          `  total = ${names.join(' + ')}`,
          '  PRINT "Sum is", total',
          'STOP',
        ]),
        confidence: 0.93,
        assumptions: [`Assumed ${count} values are entered.`],
      };
    },
  },
  {
    id: 'greeting',
    matches: (q) => /\bhello\b|\bgreet\b|greeting|welcome/i.test(q),
    build: () => ({
      title: 'Hello, World!',
      explanation:
        'This program prints a single greeting. It needs no input, so it runs the same way every time. It is the smallest complete program you can write in pseudocode.',
      code: pad(['START', '  PRINT "Hello, World!"', 'STOP']),
      confidence: 0.9,
      assumptions: ['Assumed a classic "Hello, World!" message rather than a personalised greeting.'],
    }),
  },
];

function fallbackProgram(question: string): GeneratedProgram {
  const topic = question.trim().replace(/\s+/g, ' ').replace(/["'`]/g, '').slice(0, 60) || 'your idea';
  const code = pad([
    'START',
    `  PRINT "Let's build: ${topic}"`,
    '  // TODO: list the values this program needs, then read them with INPUT.',
    '  value = 0',
    '  // TODO: replace the placeholder value with the real calculation.',
    '  PRINT "Result:", value',
    'STOP',
  ]);
  return {
    code,
    language: 'pseudocode',
    title: `Starter: ${topic}`,
    explanation: `I could not match this request to one of the built-in classroom patterns, so here is a working skeleton instead of nothing. It already starts, prints a title and stops. Replace the TODO lines with the real inputs, calculation and output for your task.`,
    confidence: 0.35,
    assumptions: [
      'The request was not recognised, so this is a generic starter rather than a finished solution.',
      'Assumed the program reads its inputs at run time and prints one result.',
      'Assumed pseudocode is the target language because the editor converts it to C, C++ and Python.',
    ],
  };
}

export function generateProgram(prompt: string): GeneratedProgram {
  const question = (prompt ?? '').trim();
  if (!question) {
    const draft = fallbackProgram(question);
    return { ...draft, title: 'Starter program', explanation: 'No prompt was given, so here is a minimal program you can edit. Add the inputs, the work and the output for your task, then convert it to Python, C or C++.', confidence: 0.3 };
  }
  const context: PromptContext = { numbers: promptNumbers(question), question };
  const lower = question.toLowerCase();
  const pattern = PROMPT_PATTERNS.find((candidate) => candidate.matches(lower));
  if (!pattern) return fallbackProgram(question);
  const draft = pattern.build(context);
  return {
    code: draft.code,
    language: 'pseudocode',
    title: draft.title,
    explanation: draft.explanation,
    confidence: Math.max(0.5, Math.min(0.98, draft.confidence)),
    assumptions: draft.assumptions,
  };
}

/* ------------------------------------------------------------------ */
/* Small arithmetic evaluator (used by the quiz tutor)                 */
/* ------------------------------------------------------------------ */

function evaluateSimpleArithmetic(expression: string): number | null {
  const compact = expression.replace(/\s+/g, '');
  const tokens = compact.match(/\d+(?:\.\d+)?|[+\-*/%()]/g);
  if (!tokens || tokens.join('') !== compact) return null;
  let index = 0;
  const peek = (): string | undefined => tokens[index];
  const take = (): string | undefined => tokens[index++];
  const factor = (): number => {
    const token = take();
    if (token === undefined) throw new Error('unexpected end');
    if (token === '(') {
      const value = expressionValue();
      if (take() !== ')') throw new Error('missing bracket');
      return value;
    }
    if (token === '-') return -factor();
    if (token === '+') return factor();
    if (/^\d/.test(token)) return Number(token);
    throw new Error('unexpected token');
  };
  const term = (): number => {
    let value = factor();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const operator = take();
      const right = factor();
      if ((operator === '/' || operator === '%') && right === 0) throw new Error('division by zero');
      value = operator === '*' ? value * right : operator === '/' ? value / right : value % right;
    }
    return value;
  };
  const expressionValue = (): number => {
    let value = term();
    while (peek() === '+' || peek() === '-') {
      const operator = take();
      const right = term();
      value = operator === '+' ? value + right : value - right;
    }
    return value;
  };
  try {
    const result = expressionValue();
    if (index !== tokens.length) return null;
    return Number.isFinite(result) ? result : null;
  } catch {
    return null;
  }
}
