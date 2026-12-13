import type { Language } from '@/lib/lang/ast';
import type { AISettings } from '@/lib/ai/types';
import type { TestCase, TestOutcome } from '@/lib/runtime/types';

export type Role = 'teacher' | 'student';
export type ThemeMode = 'light' | 'dark' | 'system';
export type Level = 'beginner' | 'intermediate' | 'advanced';
export type LessonStatus = 'not_started' | 'in_progress' | 'completed';

export interface Profile {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
}

export interface Student {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  xp: number;
  streak: number;
  joinedAt: string;
  lastActive: string;
}

export type LessonBlock =
  | {
      id: string;
      type: 'text';
      title: string;
      body: string;
    }
  | {
      id: string;
      type: 'callout';
      tone: 'info' | 'tip' | 'warning' | 'success';
      title: string;
      body: string;
    }
  | {
      id: string;
      type: 'code';
      title: string;
      language: Language;
      code: string;
      caption: string;
    }
  | {
      id: string;
      type: 'flowchart';
      title: string;
      code: string;
      caption: string;
    }
  | {
      id: string;
      type: 'quiz';
      question: string;
      options: string[];
      answerIndex: number;
      explanation: string;
    }
  | {
      id: string;
      type: 'challenge';
      title: string;
      brief: string;
      language: Language;
      starterCode: string;
      tests: TestCase[];
      hints: string[];
      xp: number;
    };

export interface Lesson {
  id: string;
  title: string;
  description: string;
  subject: string;
  level: Level;
  emoji: string;
  tags: string[];
  objectives: string[];
  blocks: LessonBlock[];
  published: boolean;
  authorId: string;
  createdAt: string;
  updatedAt: string;
  estimatedMinutes: number;
}

export interface Assignment {
  id: string;
  title: string;
  brief: string;
  language: Language;
  starterCode: string;
  tests: TestCase[];
  dueAt: string | null;
  published: boolean;
  createdAt: string;
  authorId: string;
  lessonId: string | null;
  xp: number;
}

export interface Submission {
  id: string;
  assignmentId: string;
  studentId: string;
  code: string;
  submittedAt: string;
  score: number;
  passed: boolean;
  outcomes: TestOutcome[];
  attempt: number;
}

export interface LessonProgress {
  studentId: string;
  lessonId: string;
  completedBlockIds: string[];
  quizScores: Record<string, number>;
  /** True once the one-time lesson-completion XP has been awarded. */
  bonusAwarded?: boolean;
  percent: number;
  status: LessonStatus;
  secondsSpent: number;
  updatedAt: string;
}

export interface ActivityEvent {
  id: string;
  studentId: string;
  type: 'lesson_completed' | 'quiz_passed' | 'assignment_submitted' | 'xp' | 'lesson_started';
  message: string;
  at: string;
  xp: number;
}

export interface Classroom {
  id: string;
  name: string;
  description: string;
  joinCode: string;
  teacherId: string;
  createdAt: string;
  announcement: string;
}

export interface AppData {
  version: number;
  role: Role;
  theme: ThemeMode;
  reduceMotion: boolean;
  teacher: Profile;
  currentStudentId: string;
  classroom: Classroom;
  students: Student[];
  lessons: Lesson[];
  assignments: Assignment[];
  submissions: Submission[];
  progress: LessonProgress[];
  activity: ActivityEvent[];
  ai: AISettings;
  workspace: {
    language: Language;
    target: Language;
    drafts: Record<Language, string>;
    inputs: string;
  };
}

export interface QuizAnswer {
  blockId: string;
  selectedIndex: number;
  correct: boolean;
}

