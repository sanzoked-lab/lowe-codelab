/**
 * Lowe CodeLab — language engine public API.
 *
 *   parse(source, language)       -> ParseResult
 *   generate(program, target)     -> GenerateResult
 *   convert(source, from, to)     -> ConversionResult
 *   detectLanguage(source)        -> Language
 *   SAMPLE_PROGRAMS               -> sample source for every language
 */

import type {
  ConversionResult,
  RepairConversionResult,
  Diagnostic,
  GenerateResult,
  Language,
  ParseResult,
  Program,
} from './ast';
import { emptyProgram, LANGUAGE_LABELS } from './ast';
import { detectLanguage } from './detect';
import { generate as generateProgram } from './generate';
import { parseC } from './parse-c';
import { repairProgram } from './repair';
import { parsePseudocode } from './parse-pseudocode';
import { parsePython } from './parse-python';
import { SAMPLE_PROGRAMS } from './samples';

export * from './ast';
export { SAMPLE_PROGRAMS } from './samples';
export { detectLanguage } from './detect';

const KNOWN_LANGUAGES: Language[] = ['pseudocode', 'python', 'c', 'cpp'];

function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (KNOWN_LANGUAGES as string[]).includes(value);
}

function unknownLanguageDiagnostic(language: unknown): Diagnostic {
  return {
    line: 1,
    message: `Unknown language "${String(language)}"; pseudocode was used instead.`,
    severity: 'error',
  };
}

export function parse(source: string, language: Language): ParseResult {
  const text = typeof source === 'string' ? source : '';
  if (!isLanguage(language)) {
    const result = parsePseudocode(text);
    return { program: result.program, diagnostics: [unknownLanguageDiagnostic(language), ...result.diagnostics] };
  }

  try {
    switch (language) {
      case 'pseudocode':
        return parsePseudocode(text);
      case 'python':
        return parsePython(text);
      case 'c':
        return parseC(text, 'c');
      case 'cpp':
        return parseC(text, 'cpp');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown parser failure.';
    return {
      program: emptyProgram(language),
      diagnostics: [{ line: 1, message: `Could not parse ${LANGUAGE_LABELS[language]} source: ${message}`, severity: 'error' }],
    };
  }
}

/**
 * Repair the source first, convert from the repaired AST, then re-parse the
 * target. The result is only applicable when the generated target is valid.
 */
export function convertWithRepair(
  source: string,
  from: Language,
  to: Language,
): RepairConversionResult {
  const repair = repairProgram(source, from);
  const effective = repair.changed ? repair.code : source;
  const converted = convert(effective, from, to);
  let diagnostics = [...converted.diagnostics];
  let targetValid = true;

  if (converted.code.trim().length > 0) {
    const targetParse = parse(converted.code, to);
    const targetErrors = targetParse.diagnostics.filter((entry) => entry.severity === 'error');
    if (targetErrors.length > 0) {
      targetValid = false;
      diagnostics = [
        ...diagnostics,
        ...targetErrors.map((entry) => ({
          line: entry.line,
          message: `Generated ${LANGUAGE_LABELS[to]} did not parse: ${entry.message}`,
          severity: 'error' as const,
        })),
      ];
    }
  }

  return {
    ...converted,
    diagnostics,
    ok: converted.ok && targetValid,
    sourceRepaired: repair.changed,
    repairEdits: repair.edits.length,
  };
}

export function generate(program: Program, target: Language): GenerateResult {
  if (!isLanguage(target)) {
    return {
      code: '',
      diagnostics: [unknownLanguageDiagnostic(target)],
    };
  }
  try {
    return generateProgram(program, target);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown generation failure.';
    return {
      code: '',
      diagnostics: [{ line: 1, message: `Could not generate ${LANGUAGE_LABELS[target]} code: ${message}`, severity: 'error' }],
    };
  }
}

export function convert(source: string, from: Language, to: Language): ConversionResult {
  const sourceLanguage: Language = isLanguage(from) ? from : 'pseudocode';
  const targetLanguage: Language = isLanguage(to) ? to : 'pseudocode';

  const parsed = parse(source, from);
  const diagnostics: Diagnostic[] = [...parsed.diagnostics];

  let code = '';
  let program: Program | null = parsed.program;
  let generationFailed = false;

  try {
    const generated = generate(program, to);
    code = generated.code;
    diagnostics.push(...generated.diagnostics);
    generationFailed =
      generated.code.trim().length === 0 && generated.diagnostics.some((diag) => diag.severity === 'error');
  } catch (error) {
    generationFailed = true;
    const message = error instanceof Error ? error.message : 'Unknown generation failure.';
    diagnostics.push({ line: 1, message: `Conversion failed: ${message}`, severity: 'error' });
  }

  const parseFailed = parsed.diagnostics.some((diag) => diag.severity === 'error');
  const generationErrored = diagnostics.some((diag) => diag.severity === 'error');
  const ok = !parseFailed && !generationFailed && !generationErrored;

  // `program` is kept as a best-effort AST even when diagnostics are present,
  // so visualisers can still display whatever was recovered. If the parse
  // returned nothing at all, expose null to signal that there is no AST.
  if (!isLanguage(from) && program.body.length === 0 && program.functions.length === 0) program = null;

  return {
    ok,
    code,
    diagnostics,
    program,
    sourceLanguage,
    targetLanguage,
  };
}

