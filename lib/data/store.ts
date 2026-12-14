import { useSyncExternalStore } from 'react';
import type {
  AppData,
  Assignment,
  Lesson,
  LessonProgress,
  Role,
  Student,
  Submission,
  ThemeMode,
} from './types';
import { SEED_DATA } from './seed';
import type { TestOutcome } from '@/lib/runtime/types';
import type { AISettings } from '@/lib/ai/types';

const STORAGE_KEY = 'lowe-codelab:data:v1';

let state: AppData = SEED_DATA;
let hydrated = false;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

function persist(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be full or blocked (private mode). The app still works in memory.
  }
}

function commit(next: AppData): void {
  state = next;
  persist();
  emit();
}

function nowIso(): string {
  return new Date().toISOString();
}

export function makeId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${random}`;
}

export function hydrateStore(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      emit();
      return;
    }
    const parsed = JSON.parse(raw) as Partial<AppData>;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.lessons) || !Array.isArray(parsed.students)) {
      emit();
      return;
    }
    state = {
      ...structuredClone(SEED_DATA),
      ...parsed,
      teacher: parsed.teacher ?? SEED_DATA.teacher,
      classroom: parsed.classroom ?? SEED_DATA.classroom,
      ai: parsed.ai ?? SEED_DATA.ai,
      progress: migrateProgress(parsed.progress ?? SEED_DATA.progress),
      workspace: {
        ...SEED_DATA.workspace,
        ...(parsed.workspace ?? {}),
        drafts: {
          ...SEED_DATA.workspace.drafts,
          ...(parsed.workspace?.drafts ?? {}),
        },
      },
    } as AppData;
  } catch {
    // Corrupt storage: fall back to the demo dataset.
  }
  emit();
}

export function isHydrated(): boolean {
  return hydrated;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): AppData {
  return state;
}

function getServerSnapshot(): AppData {
  return SEED_DATA;
}

export function useAppData(): AppData {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function getAppData(): AppData {
  return state;
}

/* ------------------------------------------------------------------ */
/* Derived helpers                                                     */
/* ------------------------------------------------------------------ */

export function currentStudent(data: AppData): Student {
  return (
    data.students.find((student) => student.id === data.currentStudentId) ??
    data.students[0] ?? {
      id: '',
      name: 'No learners yet',
      email: '',
      avatarColor: 'blue',
      xp: 0,
      streak: 0,
      joinedAt: '',
      lastActive: '',
    }
  );
}

export function getLessonProgress(
  data: AppData,
  lessonId: string,
  studentId = data.currentStudentId,
): LessonProgress {
  return (
    data.progress.find((entry) => entry.lessonId === lessonId && entry.studentId === studentId) ?? {
      studentId,
      lessonId,
      completedBlockIds: [],
      quizScores: {},
      percent: 0,
      status: 'not_started',
      secondsSpent: 0,
      updatedAt: nowIso(),
    }
  );
}

function withProgress(
  data: AppData,
  lessonId: string,
  studentId: string,
  update: (record: LessonProgress) => LessonProgress,
): { data: AppData; record: LessonProgress } {
  const existing = data.progress.find(
    (entry) => entry.lessonId === lessonId && entry.studentId === studentId,
  );
  const base: LessonProgress =
    existing ??
    ({
      studentId,
      lessonId,
      completedBlockIds: [],
      quizScores: {},
      percent: 0,
      status: 'not_started',
      secondsSpent: 0,
      updatedAt: nowIso(),
    } satisfies LessonProgress);
  const next = update({ ...base, completedBlockIds: [...base.completedBlockIds], quizScores: { ...base.quizScores } });
  next.updatedAt = nowIso();
  const progress = existing
    ? data.progress.map((entry) => (entry === existing ? next : entry))
    : [...data.progress, next];
  return { data: { ...data, progress }, record: next };
}

function awardXp(data: AppData, studentId: string, amount: number): AppData {
  if (amount <= 0) return data;
  return {
    ...data,
    students: data.students.map((student) =>
      student.id === studentId
        ? { ...student, xp: student.xp + amount, lastActive: nowIso() }
        : student,
    ),
  };
}

function logActivity(data: AppData, event: Omit<import('./types').ActivityEvent, 'id' | 'at'>): AppData {
  return {
    ...data,
    activity: [
      { ...event, id: makeId('act'), at: nowIso() },
      ...data.activity,
    ].slice(0, 80),
  };
}

function recalc(
  record: LessonProgress,
  lesson: Lesson,
): LessonProgress {
  const total = lesson.blocks.length || 1;
  const unique = Array.from(new Set(record.completedBlockIds)).filter((id) =>
    lesson.blocks.some((block) => block.id === id),
  );
  const percent = Math.min(100, Math.round((unique.length / total) * 100));
  return {
    ...record,
    completedBlockIds: unique,
    percent,
    status: percent >= 100 ? 'completed' : unique.length > 0 ? 'in_progress' : 'not_started',
    updatedAt: nowIso(),
  };
}

function markLessonBonus(
  data: AppData,
  lessonId: string,
  studentId: string,
): AppData {
  return {
    ...data,
    progress: data.progress.map((entry) =>
      entry.lessonId === lessonId && entry.studentId === studentId
        ? { ...entry, bonusAwarded: true }
        : entry,
    ),
  };
}

function migrateProgress(progress: LessonProgress[]): LessonProgress[] {
  return progress.map((entry) =>
    entry.status === 'completed' && entry.bonusAwarded === undefined
      ? { ...entry, bonusAwarded: true }
      : entry,
  );
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

export const actions = {
  setRole(role: Role): void {
    commit({ ...state, role });
  },

  setTheme(theme: ThemeMode): void {
    commit({ ...state, theme });
  },

  setReduceMotion(reduceMotion: boolean): void {
    commit({ ...state, reduceMotion });
  },

  updateWorkspace(patch: Partial<AppData['workspace']>): void {
    commit({ ...state, workspace: { ...state.workspace, ...patch } });
  },

  updateDraft(language: keyof AppData['workspace']['drafts'], code: string): void {
    commit({
      ...state,
      workspace: {
        ...state.workspace,
        drafts: { ...state.workspace.drafts, [language]: code },
      },
    });
  },

  saveLesson(lesson: Lesson): void {
    const exists = state.lessons.some((entry) => entry.id === lesson.id);
    const nextLesson = { ...lesson, updatedAt: nowIso() };
    const progress = exists
      ? state.progress.map((entry) => {
          if (entry.lessonId !== lesson.id) return entry;
          const recalculated = recalc(entry, nextLesson);
          return {
            ...recalculated,
            // Editing a completed lesson must not let a learner earn the
            // completion bonus twice. If the edit itself makes a lesson
            // complete, do not award retroactively either.
            bonusAwarded: entry.bonusAwarded ?? recalculated.status === 'completed',
          };
        })
      : state.progress;
    commit({
      ...state,
      lessons: exists
        ? state.lessons.map((entry) => (entry.id === lesson.id ? nextLesson : entry))
        : [nextLesson, ...state.lessons],
      progress,
    });
  },

  deleteLesson(lessonId: string): void {
    commit({
      ...state,
      lessons: state.lessons.filter((lesson) => lesson.id !== lessonId),
      progress: state.progress.filter((entry) => entry.lessonId !== lessonId),
    });
  },

  duplicateLesson(lessonId: string): void {
    const source = state.lessons.find((lesson) => lesson.id === lessonId);
    if (!source) return;
    const copy: Lesson = {
      ...structuredClone(source),
      id: makeId('lesson'),
      title: `${source.title} (copy)`,
      published: false,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      authorId: state.teacher.id,
    };
    commit({ ...state, lessons: [copy, ...state.lessons] });
  },

  setLessonPublished(lessonId: string, published: boolean): void {
    commit({
      ...state,
      lessons: state.lessons.map((lesson) =>
        lesson.id === lessonId ? { ...lesson, published, updatedAt: nowIso() } : lesson,
      ),
    });
  },

  saveAssignment(assignment: Assignment): void {
    const exists = state.assignments.some((entry) => entry.id === assignment.id);
    commit({
      ...state,
      assignments: exists
        ? state.assignments.map((entry) => (entry.id === assignment.id ? assignment : entry))
        : [assignment, ...state.assignments],
    });
  },

  deleteAssignment(assignmentId: string): void {
    commit({
      ...state,
      assignments: state.assignments.filter((entry) => entry.id !== assignmentId),
      submissions: state.submissions.filter((entry) => entry.assignmentId !== assignmentId),
    });
  },

  setAssignmentPublished(assignmentId: string, published: boolean): void {
    commit({
      ...state,
      assignments: state.assignments.map((entry) =>
        entry.id === assignmentId ? { ...entry, published } : entry,
      ),
    });
  },

  submitAssignment(input: {
    assignmentId: string;
    code: string;
    outcomes: TestOutcome[];
    score: number;
    passed: boolean;
  }): Submission {
    const student = currentStudent(state);
    const attempt =
      state.submissions.filter(
        (entry) => entry.assignmentId === input.assignmentId && entry.studentId === student.id,
      ).length + 1;
    const submission: Submission = {
      id: makeId('sub'),
      assignmentId: input.assignmentId,
      studentId: student.id,
      code: input.code,
      submittedAt: nowIso(),
      score: input.score,
      passed: input.passed,
      outcomes: input.outcomes,
      attempt,
    };
    const hadPassing = state.submissions.some(
      (entry) =>
        entry.assignmentId === input.assignmentId &&
        entry.studentId === student.id &&
        entry.passed,
    );
    const assignment = state.assignments.find((entry) => entry.id === input.assignmentId);
    let next: AppData = {
      ...state,
      submissions: [submission, ...state.submissions],
    };
    next = logActivity(next, {
      studentId: student.id,
      type: 'assignment_submitted',
      message: input.passed
        ? `Scored ${input.score}% on “${assignment?.title ?? 'an assignment'}”`
        : `Submitted “${assignment?.title ?? 'an assignment'}” (${input.score}%)`,
      xp: 0,
    });
    if (input.passed && !hadPassing) {
      const xp = assignment?.xp ?? 50;
      next = awardXp(next, student.id, xp);
      next = logActivity(next, {
        studentId: student.id,
        type: 'xp',
        message: `Earned ${xp} XP for “${assignment?.title ?? 'an assignment'}”`,
        xp,
      });
    }
    commit(next);
    return submission;
  },

  recordBlockComplete(lessonId: string, blockId: string, studentId = state.currentStudentId): void {
    const lesson = state.lessons.find((entry) => entry.id === lessonId);
    if (!lesson) return;
    const block = lesson.blocks.find((entry) => entry.id === blockId);
    const before = getLessonProgress(state, lessonId, studentId);
    if (before.completedBlockIds.includes(blockId)) return;
    const result = withProgress(state, lessonId, studentId, (record) =>
      recalc(
        { ...record, completedBlockIds: [...record.completedBlockIds, blockId] },
        lesson,
      ),
    );
    let next = result.data;
    if (block?.type === 'challenge' && block.xp > 0) {
      next = awardXp(next, studentId, block.xp);
      next = logActivity(next, {
        studentId,
        type: 'xp',
        message: `Solved “${block.title}” and earned ${block.xp} XP`,
        xp: block.xp,
      });
    }
    const wasComplete = before.status === 'completed';
    if (!wasComplete && result.record.status === 'completed' && !result.record.bonusAwarded) {
      next = markLessonBonus(next, lessonId, studentId);
      next = awardXp(next, studentId, 120);
      next = logActivity(next, {
        studentId,
        type: 'lesson_completed',
        message: `Completed “${lesson.title}”`,
        xp: 120,
      });
    }
    commit(next);
  },

  recordQuiz(
    lessonId: string,
    blockId: string,
    selectedIndex: number,
    correct: boolean,
  ): void {
    const lesson = state.lessons.find((entry) => entry.id === lessonId);
    if (!lesson) return;
    const before = getLessonProgress(state, lessonId, state.currentStudentId);
    const result = withProgress(state, lessonId, state.currentStudentId, (record) => {
      const completed = correct
        ? Array.from(new Set([...record.completedBlockIds, blockId]))
        : record.completedBlockIds;
      return recalc(
        { ...record, completedBlockIds: completed, quizScores: { ...record.quizScores, [blockId]: correct ? 100 : 0 } },
        lesson,
      );
    });
    let next = result.data;
    if (before.status !== 'completed' && result.record.status === 'completed' && !result.record.bonusAwarded) {
      next = markLessonBonus(next, lessonId, state.currentStudentId);
      next = awardXp(next, state.currentStudentId, 120);
      next = logActivity(next, {
        studentId: state.currentStudentId,
        type: 'lesson_completed',
        message: `Completed “${lesson.title}”`,
        xp: 120,
      });
    }
    commit(next);
  },

  startLesson(lessonId: string): void {
    const lesson = state.lessons.find((entry) => entry.id === lessonId);
    if (!lesson) return;
    const before = getLessonProgress(state, lessonId);
    if (before.status !== 'not_started') return;
    const result = withProgress(state, lessonId, state.currentStudentId, (record) => {
      const recalculated = recalc(record, lesson);
      // Opening a lesson is progress even before the first block is completed.
      return recalculated.status === 'not_started'
        ? { ...recalculated, status: 'in_progress' }
        : recalculated;
    });
    commit(
      logActivity(result.data, {
        studentId: state.currentStudentId,
        type: 'lesson_started',
        message: `Started “${lesson.title}”`,
        xp: 0,
      }),
    );
  },

  addStudent(name: string, email: string, avatarColor = 'blue'): void {
    const student: Student = {
      id: makeId('student'),
      name: name.trim() || 'New student',
      email: email.trim() || `${name.trim().toLowerCase().replace(/\s+/g, '.') || 'student'}@codelab.school`,
      avatarColor,
      xp: 0,
      streak: 0,
      joinedAt: nowIso(),
      lastActive: nowIso(),
    };
    commit({ ...state, students: [...state.students, student] });
  },

  removeStudent(studentId: string): void {
    commit({
      ...state,
      students: state.students.filter((student) => student.id !== studentId),
      submissions: state.submissions.filter((entry) => entry.studentId !== studentId),
      progress: state.progress.filter((entry) => entry.studentId !== studentId),
    });
  },

  updateClassroom(patch: Partial<AppData['classroom']>): void {
    commit({ ...state, classroom: { ...state.classroom, ...patch } });
  },

  regenerateJoinCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let index = 0; index < 6; index += 1) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    commit({ ...state, classroom: { ...state.classroom, joinCode: code } });
    return code;
  },

  setAISettings(ai: AISettings): void {
    commit({ ...state, ai });
  },

  /**
   * Replace the whole local snapshot with a cloud classroom snapshot.
   * Used only by the optional classroom-server sync layer.
   */
  replaceData(next: AppData): void {
    if (
      !next ||
      typeof next !== 'object' ||
      !Array.isArray(next.lessons) ||
      !Array.isArray(next.assignments) ||
      !Array.isArray(next.students) ||
      !Array.isArray(next.progress)
    ) {
      return;
    }
    state = { ...next, version: 1 };
    persist();
    emit();
  },

  resetDemo(): void {
    const fresh = structuredClone(SEED_DATA);
    state = fresh;
    try {
      if (typeof window !== 'undefined') {
        const keys: string[] = [];
        for (let index = 0; index < window.localStorage.length; index += 1) {
          const key = window.localStorage.key(index);
          if (!key) continue;
          if (key.startsWith('lowe-codelab:assignment:') || key === 'lowe-codelab:ai-settings:v1') {
            keys.push(key);
          }
        }
        keys.forEach((key) => window.localStorage.removeItem(key));
      }
    } catch {
      // Storage can be blocked; reset still works in memory.
    }
    persist();
    emit();
  },

  exportData(): string {
    // Never export an API key. The remote model is re-entered by the teacher
    // after restoring a backup.
    const safe: AppData = { ...state, ai: { remote: null } };
    return JSON.stringify(safe, null, 2);
  },

  importData(json: string): void {
    const parsed = JSON.parse(json) as Partial<AppData>;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.lessons) || !Array.isArray(parsed.students)) {
      throw new Error('This file is not a valid Lowe CodeLab export.');
    }
    commit({
      ...structuredClone(SEED_DATA),
      ...parsed,
      ai: parsed.ai?.remote?.apiKey?.trim() ? parsed.ai : { remote: null },
      progress: migrateProgress(parsed.progress ?? SEED_DATA.progress),
      workspace: {
        ...SEED_DATA.workspace,
        ...(parsed.workspace ?? {}),
        drafts: {
          ...SEED_DATA.workspace.drafts,
          ...(parsed.workspace?.drafts ?? {}),
        },
      },
    } as AppData);
  },
};

/** Browser storage key, exported for the pre-paint theme bootstrap. */
export const THEME_STORAGE_KEY = STORAGE_KEY;



