import { beforeEach, describe, expect, it } from 'vitest';
import { actions, getAppData } from '@/lib/data/store';
import { parse } from '@/lib/lang';
import { runProgram } from '@/lib/runtime/interpreter';

const LESSON_ID = 'lesson-2';
const QUIZ_ID = 'l2-b6';

describe('store progression and privacy', () => {
  beforeEach(() => {
    actions.resetDemo();
  });

  it('awards the lesson bonus when a quiz is the final block', () => {
    const data = getAppData();
    const lesson = data.lessons.find((entry) => entry.id === LESSON_ID);
    expect(lesson).toBeDefined();
    if (!lesson) return;

    const quizBlock = lesson.blocks.find((block) => block.id === QUIZ_ID);
    expect(quizBlock?.type).toBe('quiz');

    const otherBlocks = lesson.blocks.filter((block) => block.id !== QUIZ_ID);
    for (const block of otherBlocks) {
      actions.recordBlockComplete(LESSON_ID, block.id);
    }

    const beforeQuiz = getAppData();
    const xpBefore = beforeQuiz.students.find((student) => student.id === beforeQuiz.currentStudentId)?.xp ?? 0;
    const progressBefore = beforeQuiz.progress.find(
      (entry) => entry.lessonId === LESSON_ID && entry.studentId === beforeQuiz.currentStudentId,
    );
    expect(progressBefore?.status).not.toBe('completed');

    actions.recordQuiz(LESSON_ID, QUIZ_ID, 1, true);

    const after = getAppData();
    const xpAfter = after.students.find((student) => student.id === after.currentStudentId)?.xp ?? 0;
    const progressAfter = after.progress.find(
      (entry) => entry.lessonId === LESSON_ID && entry.studentId === after.currentStudentId,
    );
    expect(progressAfter?.status).toBe('completed');
    expect(xpAfter - xpBefore).toBeGreaterThanOrEqual(120);
    expect(after.activity.some((event) => event.type === 'lesson_completed' && event.message.includes(lesson.title))).toBe(true);
  });

  it('marks a lesson in progress on open and logs the start once', () => {
    actions.startLesson('lesson-5');

    const started = getAppData();
    const record = started.progress.find(
      (entry) => entry.lessonId === 'lesson-5' && entry.studentId === started.currentStudentId,
    );
    expect(record?.status).toBe('in_progress');
    expect(record?.percent).toBe(0);

    const starts = () =>
      getAppData().activity.filter(
        (event) => event.type === 'lesson_started' && event.message.includes('Arrays & Lists'),
      ).length;
    expect(starts()).toBe(1);

    actions.startLesson('lesson-5');
    expect(starts()).toBe(1);
  });

  it('recalculates progress and does not re-award the completion bonus after an edit', () => {
    const data = getAppData();
    const lesson = data.lessons.find((entry) => entry.id === 'lesson-4');
    expect(lesson).toBeDefined();
    if (!lesson) return;

    for (const block of lesson.blocks) {
      actions.recordBlockComplete(lesson.id, block.id);
    }

    const completed = getAppData();
    const xpAfterCompletion = completed.students.find((student) => student.id === completed.currentStudentId)?.xp ?? 0;
    const completedProgress = completed.progress.find(
      (entry) => entry.lessonId === lesson.id && entry.studentId === completed.currentStudentId,
    );
    expect(completedProgress?.status).toBe('completed');
    expect(completedProgress?.bonusAwarded).toBe(true);

    const extraBlock = {
      id: 'l4-extra',
      type: 'text' as const,
      title: 'Extra note',
      body: 'Added after completion.',
    };
    actions.saveLesson({ ...lesson, blocks: [...lesson.blocks, extraBlock] });

    const edited = getAppData();
    const editedProgress = edited.progress.find(
      (entry) => entry.lessonId === lesson.id && entry.studentId === edited.currentStudentId,
    );
    expect(editedProgress?.percent).toBeLessThan(100);
    expect(editedProgress?.status).toBe('in_progress');
    expect(editedProgress?.bonusAwarded).toBe(true);

    actions.recordBlockComplete(lesson.id, extraBlock.id);

    const finished = getAppData();
    const xpAfterExtra = finished.students.find((student) => student.id === finished.currentStudentId)?.xp ?? 0;
    expect(finished.progress.find(
      (entry) => entry.lessonId === lesson.id && entry.studentId === finished.currentStudentId,
    )?.status).toBe('completed');
    expect(xpAfterExtra).toBe(xpAfterCompletion);
  });

  it('never exports an API key', () => {
    actions.setAISettings({
      remote: { baseUrl: 'https://example.com/v1', model: 'test-model', apiKey: 'sk-secret-value' },
    });
    const exported = JSON.parse(actions.exportData()) as { ai?: { remote?: unknown } };
    expect(JSON.stringify(exported)).not.toContain('sk-secret-value');
    expect(exported.ai?.remote).toBeNull();
  });

  it('keeps the canonical lesson examples executable after a reset', () => {
    const data = getAppData();
    const pythonExample = data.lessons
      .flatMap((lesson) => lesson.blocks)
      .find((block) => block.id === 'l5-b6');
    expect(pythonExample?.type).toBe('code');
    if (!pythonExample || pythonExample.type !== 'code') return;

    const parsed = parse(pythonExample.code, 'python');
    expect(parsed.diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
    const execution = runProgram(parsed.program);
    expect(execution.ok, execution.error ?? '').toBe(true);
    expect(execution.output).toEqual(['45']);
  });
});


