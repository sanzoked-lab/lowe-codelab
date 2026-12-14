import { describe, expect, it } from 'vitest';
import {
  buildCurriculumPackage,
  parseCurriculumPackage,
  CURRICULUM_SCHEMA,
} from '@/lib/curriculum/package';
import type { Assignment, Lesson } from '@/lib/data/types';

const lesson: Lesson = {
  id: 'lesson-test',
  title: 'Test lesson',
  description: 'A test',
  subject: 'CS',
  level: 'beginner',
  emoji: '🧪',
  tags: ['test'],
  objectives: ['learn'],
  blocks: [],
  published: true,
  authorId: 'teacher-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  estimatedMinutes: 10,
};

const assignment: Assignment = {
  id: 'assignment-test',
  title: 'Test assignment',
  brief: 'Write it',
  language: 'pseudocode',
  starterCode: 'START\nSTOP',
  tests: [],
  dueAt: null,
  published: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  authorId: 'teacher-1',
  lessonId: null,
  xp: 50,
};

describe('curriculum packages', () => {
  it('exports and imports lessons and assignments', () => {
    const raw = buildCurriculumPackage([lesson], [assignment]);
    const result = parseCurriculumPackage(raw);
    expect(result.ok).toBe(true);
    expect(result.data?.lessons).toHaveLength(1);
    expect(result.data?.assignments).toHaveLength(1);
    expect(result.data?.lessons[0].title).toBe('Test lesson');
  });

  it('rejects malformed JSON and foreign packages', () => {
    expect(parseCurriculumPackage('{').errors[0]).toContain('valid JSON');
    const foreign = JSON.stringify({ schema: 'something-else', version: 1, lessons: [], assignments: [] });
    const result = parseCurriculumPackage(foreign);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('not a Lowe CodeLab');
  });

  it('rejects duplicate ids and invalid records', () => {
    const raw = JSON.stringify({
      schema: CURRICULUM_SCHEMA,
      version: 1,
      lessons: [lesson, lesson],
      assignments: [{ id: 'broken' }],
    });
    const result = parseCurriculumPackage(raw);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('Duplicate');
    expect(result.errors.join(' ')).toContain('Assignment 1');
  });

  it('rejects unsupported versions', () => {
    const raw = JSON.stringify({
      schema: CURRICULUM_SCHEMA,
      version: 99,
      lessons: [],
      assignments: [],
    });
    const result = parseCurriculumPackage(raw);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('Unsupported');
  });

  it('warns about empty packages', () => {
    const raw = JSON.stringify({ schema: CURRICULUM_SCHEMA, version: 1, lessons: [], assignments: [] });
    const result = parseCurriculumPackage(raw);
    expect(result.ok).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
  });
});

