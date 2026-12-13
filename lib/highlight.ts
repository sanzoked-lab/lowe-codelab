import type { Language } from '@/lib/lang/ast';

export type TokenType = 'plain' | 'kw' | 'str' | 'num' | 'com' | 'fn' | 'op';

export interface Token {
  text: string;
  type: TokenType;
}

const KEYWORDS = new Set([
  'start',
  'stop',
  'begin',
  'end',
  'input',
  'output',
  'print',
  'read',
  'write',
  'display',
  'set',
  'declare',
  'as',
  'integer',
  'real',
  'string',
  'boolean',
  'if',
  'then',
  'else',
  'elseif',
  'endif',
  'while',
  'do',
  'endwhile',
  'for',
  'to',
  'step',
  'endfor',
  'next',
  'function',
  'endfunction',
  'return',
  'break',
  'continue',
  'and',
  'or',
  'not',
  'true',
  'false',
  'repeat',
  'until',
  'def',
  'elif',
  'in',
  'range',
  'import',
  'from',
  'pass',
  'class',
  'lambda',
  'None',
  'True',
  'False',
  'int',
  'float',
  'double',
  'char',
  'bool',
  'void',
  'long',
  'short',
  'unsigned',
  'const',
  'static',
  'struct',
  'include',
  'using',
  'namespace',
  'std',
  'cout',
  'cin',
  'endl',
  'printf',
  'scanf',
  'main',
  'auto',
  'new',
  'delete',
  'switch',
  'case',
  'default',
]);

export function highlightLine(line: string, language: Language): Token[] {
  const commentMarker =
    language === 'python' || language === 'pseudocode' ? '#' : '//';
  let code = line;
  let comment = '';
  const markerIndex = findCommentIndex(line, commentMarker);
  if (markerIndex >= 0) {
    code = line.slice(0, markerIndex);
    comment = line.slice(markerIndex);
  }

  const tokens: Token[] = [];
  const pattern = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b\d+(?:\.\d+)?\b|[A-Za-z_]\w*|\s+|.)/g;
  let match: RegExpExecArray | null;
  const parts: Token[] = [];
  while ((match = pattern.exec(code)) !== null) {
    const text = match[0];
    if (/^["']/.test(text)) {
      parts.push({ text, type: 'str' });
    } else if (/^\d/.test(text)) {
      parts.push({ text, type: 'num' });
    } else if (/^[A-Za-z_]/.test(text)) {
      const lower = text.toLowerCase();
      if (KEYWORDS.has(lower) || KEYWORDS.has(text)) {
        parts.push({ text, type: 'kw' });
      } else {
        const rest = code.slice(pattern.lastIndex);
        const isCall = /^\s*\(/.test(rest);
        parts.push({ text, type: isCall ? 'fn' : 'plain' });
      }
    } else if (/^[+\-*/%=<>!&|^~:]+$/.test(text)) {
      parts.push({ text, type: 'op' });
    } else {
      parts.push({ text, type: 'plain' });
    }
  }

  // merge adjacent plain tokens for fewer DOM nodes
  for (const token of parts) {
    const last = tokens[tokens.length - 1];
    if (last && last.type === token.type && token.type === 'plain') {
      last.text += token.text;
    } else {
      tokens.push(token);
    }
  }

  if (comment) tokens.push({ text: comment, type: 'com' });
  return tokens.length > 0 ? tokens : [{ text: line, type: 'plain' }];
}

function findCommentIndex(line: string, marker: string): number {
  let quote: string | null = null;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quote) {
      if (char === '\\') index += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (line.startsWith(marker, index)) return index;
  }
  return -1;
}
