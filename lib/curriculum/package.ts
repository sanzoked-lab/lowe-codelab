import type { Assignment, Lesson } from '@/lib/data/types';

export const CURRICULUM_SCHEMA = 'lowe-codelab/curriculum';
export const CURRICULUM_VERSION = 1;

export interface CurriculumPackage {
  schema: typeof CURRICULUM_SCHEMA;
  version: typeof CURRICULUM_VERSION;
  exportedAt: string;
  lessons: Lesson[];
  assignments: Assignment[];
}

export interface CurriculumParseResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  data: CurriculumPackage | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validLesson(value: unknown): value is Lesson {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.title === 'string' &&
    value.title.length > 0 &&
    Array.isArray(value.blocks)
  );
}

function validAssignment(value: unknown): value is Assignment {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.title === 'string' &&
    value.title.length > 0 &&
    Array.isArray(value.tests)
  );
}

export function buildCurriculumPackage(lessons: Lesson[], assignments: Assignment[]): string {
  const payload: CurriculumPackage = {
    schema: CURRICULUM_SCHEMA,
    version: CURRICULUM_VERSION,
    exportedAt: new Date().toISOString(),
    lessons,
    assignments,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseCurriculumPackage(text: string): CurriculumParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['This file is not valid JSON.'], warnings, data: null };
  }
  if (!isRecord(parsed)) {
    return { ok: false, errors: ['A curriculum package must be a JSON object.'], warnings, data: null };
  }
  if (parsed.schema !== CURRICULUM_SCHEMA) {
    errors.push('This is not a Lowe CodeLab curriculum package.');
  }
  if (parsed.version !== CURRICULUM_VERSION) {
    errors.push(`Unsupported package version: ${String(parsed.version)}.`);
  }
  const lessons = Array.isArray(parsed.lessons) ? (parsed.lessons as unknown[]) : null;
  const assignments = Array.isArray(parsed.assignments) ? (parsed.assignments as unknown[]) : null;
  if (!lessons) errors.push('The package is missing its lessons array.');
  if (!assignments) errors.push('The package is missing its assignments array.');
  if (errors.length > 0 || !lessons || !assignments) return { ok: false, errors, warnings, data: null };

  if (lessons.length > 500 || assignments.length > 500) {
    errors.push('A package may contain at most 500 lessons and 500 assignments.');
  }

  const checkedLessons: Lesson[] = [];
  const checkedAssignments: Assignment[] = [];
  const ids = new Set<string>();

  lessons.forEach((value, index) => {
    if (!validLesson(value)) {
      errors.push(`Lesson ${index + 1} is missing required fields.`);
      return;
    }
    if (ids.has(value.id)) {
      errors.push(`Duplicate content id: ${value.id}.`);
      return;
    }
    ids.add(value.id);
    checkedLessons.push(value);
  });

  assignments.forEach((value, index) => {
    if (!validAssignment(value)) {
      errors.push(`Assignment ${index + 1} is missing required fields.`);
      return;
    }
    if (ids.has(value.id)) {
      errors.push(`Duplicate content id: ${value.id}.`);
      return;
    }
    ids.add(value.id);
    checkedAssignments.push(value);
  });

  if (checkedLessons.length === 0 && checkedAssignments.length === 0) {
    warnings.push('The package contains no lessons or assignments.');
  }

  if (errors.length > 0) return { ok: false, errors, warnings, data: null };
  return {
    ok: true,
    errors,
    warnings,
    data: {
      schema: CURRICULUM_SCHEMA,
      version: CURRICULUM_VERSION,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      lessons: checkedLessons,
      assignments: checkedAssignments,
    },
  };
}

