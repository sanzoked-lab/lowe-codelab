/**
 * Lowe CodeLab — language detection.
 *
 * Heuristic, score based detection for the four languages supported by the
 * editor. It is deliberately forgiving: if nothing matches we fall back to
 * pseudocode, which is the teaching default.
 */

import type { Language } from './ast';

interface Signal {
  language: Language;
  pattern: RegExp;
  weight: number;
}

/**
 * Each signal is a small piece of syntax that is a strong hint for one
 * language. Weights are summed and the highest score wins. Ties are broken by
 * the order of `TIE_ORDER` below (pseudocode last because it is the default).
 */
const SIGNALS: Signal[] = [
  /* ---------------------------------------------------------------- C++ */
  { language: 'cpp', pattern: /#\s*include\s*<(iostream|string|vector|sstream|cmath|algorithm|array)>/i, weight: 8 },
  { language: 'cpp', pattern: /\bstd\s*::\s*(cout|cin|cerr|endl|string|vector)\b/, weight: 6 },
  { language: 'cpp', pattern: /\busing\s+namespace\s+std\s*;/, weight: 6 },
  { language: 'cpp', pattern: /\b(cout|cin)\s*<</, weight: 5 },
  { language: 'cpp', pattern: /\bcout\s*<</, weight: 3 },
  { language: 'cpp', pattern: /\bendl\s*;/, weight: 2 },
  { language: 'cpp', pattern: /\bstd\s*::\s*/, weight: 3 },
  { language: 'cpp', pattern: /\bstring\s+\w+\s*[=;(]/, weight: 2 },

  /* ------------------------------------------------------------------ C */
  { language: 'c', pattern: /#\s*include\s*</, weight: 5 },
  { language: 'c', pattern: /\bprintf\s*\(/, weight: 5 },
  { language: 'c', pattern: /\bscanf\s*\(/, weight: 5 },
  { language: 'c', pattern: /\bint\s+main\s*\(/, weight: 3 },
  { language: 'c', pattern: /\b(?:int|float|double|char|long|short|void)\s+\w+\s*\([^)]*\)\s*\{/, weight: 3 },
  { language: 'c', pattern: /^\s*#\s*define\b/m, weight: 3 },
  { language: 'c', pattern: /\b(?:int|double|float|char|long)\s+\w+\s*(?:\[[^\]]*\])?\s*(?:=[^;]*)?;/, weight: 2 },
  { language: 'c', pattern: /[{}]/, weight: 1 },
  { language: 'c', pattern: /;\s*$/m, weight: 1 },

  /* -------------------------------------------------------------- Python */
  { language: 'python', pattern: /^\s*def\s+\w+\s*\([^)]*\)\s*:/m, weight: 8 },
  { language: 'python', pattern: /^\s*(?:if|elif|else|while|for|with|try|except|finally|class)\b[^\n]*:\s*(?:#.*)?$/m, weight: 5 },
  { language: 'python', pattern: /^\s*elif\b/m, weight: 5 },
  { language: 'python', pattern: /^\s*import\s+\w+/m, weight: 4 },
  { language: 'python', pattern: /^\s*from\s+\w+\s+import\b/m, weight: 4 },
  { language: 'python', pattern: /^\s*print\s*\(/m, weight: 4 },
  { language: 'python', pattern: /\b(int|float|str|bool)?\s*\(\s*input\s*\(/, weight: 5 },
  { language: 'python', pattern: /\bfor\s+\w+\s+in\s+range\s*\(/, weight: 5 },
  { language: 'python', pattern: /\b(?:True|False|None)\b/, weight: 2 },
  { language: 'python', pattern: /^\s+(?:if|for|while|print|return|def)\b/m, weight: 1 },

  /* ---------------------------------------------------------- Pseudocode */
  { language: 'pseudocode', pattern: /^\s*START\s*$/im, weight: 7 },
  { language: 'pseudocode', pattern: /^\s*STOP\s*$/im, weight: 5 },
  { language: 'pseudocode', pattern: /\bDECLARE\b/i, weight: 7 },
  { language: 'pseudocode', pattern: /\bAS\s+(?:INTEGER|REAL|FLOAT|DOUBLE|STRING|BOOLEAN|BOOL|ARRAY|LIST)\b/i, weight: 5 },
  { language: 'pseudocode', pattern: /\bEND\s*(?:IF|WHILE|FOR|FUNCTION)\b/i, weight: 6 },
  { language: 'pseudocode', pattern: /\bTHEN\b/i, weight: 3 },
  { language: 'pseudocode', pattern: /←/, weight: 7 },
  { language: 'pseudocode', pattern: /^\s*(?:PRINT|INPUT|OUTPUT|READ|DISPLAY|WRITE|SET)\b/im, weight: 3 },
  { language: 'pseudocode', pattern: /\bFOR\s+\w+\s*=\s*[^\n]+\bTO\b/i, weight: 6 },
  { language: 'pseudocode', pattern: /\bFUNCTION\s+\w+\s*\(/i, weight: 3 },
  { language: 'pseudocode', pattern: /\bBEGIN\b/i, weight: 2 },
];

/** Tie-break priority: more explicit languages first, pseudocode last. */
const TIE_ORDER: Language[] = ['cpp', 'c', 'python', 'pseudocode'];

export function detectLanguage(source: string): Language {
  if (typeof source !== 'string') return 'pseudocode';
  const text = source.replace(/\r\n/g, '\n');
  if (text.trim().length === 0) return 'pseudocode';

  const scores: Record<Language, number> = {
    c: 0,
    cpp: 0,
    python: 0,
    pseudocode: 0,
  };

  for (const signal of SIGNALS) {
    if (signal.pattern.test(text)) scores[signal.language] += signal.weight;
  }

  // A couple of conflict resolutions that a simple score table gets wrong.
  // `#include <stdio.h>` + printf is C, even though both C and C++ share
  // braces and semicolons.
  if (scores.cpp > 0) scores.c = Math.max(0, scores.c - 2);
  // Python programs use `print(...)`; C uses `printf(...)`. Already weighted,
  // but make `print(` in a brace-heavy file less decisive.
  if (/\bprintf\s*\(/.test(text) || /\bscanf\s*\(/.test(text)) {
    scores.python = Math.max(0, scores.python - 4);
  }
  // Pseudocode frequently uses the word PRINT; do not let lowercase `print(`
  // pull it towards Python when explicit pseudocode keywords exist.
  if (scores.pseudocode >= 4) scores.python = Math.max(0, scores.python - 2);

  let best: Language = 'pseudocode';
  let bestScore = -1;
  for (const language of TIE_ORDER) {
    if (scores[language] > bestScore) {
      best = language;
      bestScore = scores[language];
    }
  }

  if (bestScore <= 0) return 'pseudocode';
  return best;
}
