import type { AppData, Assignment, Lesson, LessonProgress, Student, Submission } from './types';
import { getLessonProgress } from './store';

export function getStudent(data: AppData, studentId: string): Student | null {
  return data.students.find((student) => student.id === studentId) ?? null;
}

export { getLessonProgress } from './store';

export function getLesson(data: AppData, lessonId: string): Lesson | null {
  return data.lessons.find((lesson) => lesson.id === lessonId) ?? null;
}

export function getAssignment(data: AppData, assignmentId: string): Assignment | null {
  return data.assignments.find((assignment) => assignment.id === assignmentId) ?? null;
}

export function bestSubmission(
  data: AppData,
  assignmentId: string,
  studentId: string,
): Submission | null {
  const attempts = data.submissions.filter(
    (submission) => submission.assignmentId === assignmentId && submission.studentId === studentId,
  );
  if (attempts.length === 0) return null;
  return attempts.reduce((best, current) => (current.score > best.score ? current : best), attempts[0]);
}

export interface StudentStats {
  xp: number;
  streak: number;
  rank: number;
  completedLessons: number;
  totalLessons: number;
  averageQuiz: number;
  assignmentsPassed: number;
  assignmentsAssigned: number;
  completionPercent: number;
  minutesLearned: number;
  challengeXp: number;
}

export function studentStats(data: AppData, studentId: string): StudentStats {
  const student = getStudent(data, studentId);
  const publishedLessons = data.lessons.filter((lesson) => lesson.published);
  const studentProgress = data.progress.filter((entry) => entry.studentId === studentId);
  const completedLessons = publishedLessons.filter(
    (lesson) => studentProgress.find((entry) => entry.lessonId === lesson.id)?.status === 'completed',
  ).length;

  const quizValues: number[] = [];
  for (const record of studentProgress) {
    for (const value of Object.values(record.quizScores)) quizValues.push(value);
  }
  const averageQuiz = quizValues.length
    ? Math.round(quizValues.reduce((sum, value) => sum + value, 0) / quizValues.length)
    : 0;

  const assigned = data.assignments.filter((assignment) => assignment.published);
  const passed = new Set(
    data.submissions
      .filter((submission) => submission.studentId === studentId && submission.passed)
      .map((submission) => submission.assignmentId),
  );

  const minutesLearned = Math.round(
    studentProgress.reduce((sum, entry) => sum + entry.secondsSpent, 0) / 60,
  );

  const ranked = [...data.students].sort((a, b) => b.xp - a.xp);
  const rank = ranked.findIndex((entry) => entry.id === studentId) + 1;

  const challengeXp = publishedLessons.reduce((sum, lesson) => {
    const record = studentProgress.find((entry) => entry.lessonId === lesson.id);
    if (!record) return sum;
    return (
      sum +
      lesson.blocks.reduce((blockSum, block) => {
        if (block.type !== 'challenge') return blockSum;
        return record.completedBlockIds.includes(block.id) ? blockSum + block.xp : blockSum;
      }, 0)
    );
  }, 0);

  return {
    xp: student?.xp ?? 0,
    streak: student?.streak ?? 0,
    rank: rank || data.students.length,
    completedLessons,
    totalLessons: publishedLessons.length,
    averageQuiz,
    assignmentsPassed: passed.size,
    assignmentsAssigned: assigned.length,
    completionPercent: publishedLessons.length
      ? Math.round((completedLessons / publishedLessons.length) * 100)
      : 0,
    minutesLearned,
    challengeXp,
  };
}

export function progressFor(data: AppData, lessonId: string, studentId: string): LessonProgress {
  return getLessonProgress(data, lessonId, studentId);
}

export function nextLesson(data: AppData, studentId: string): Lesson | null {
  const published = data.lessons.filter((lesson) => lesson.published);
  const inProgress = published.find(
    (lesson) => getLessonProgress(data, lesson.id, studentId).status === 'in_progress',
  );
  if (inProgress) return inProgress;
  const notStarted = published.find(
    (lesson) => getLessonProgress(data, lesson.id, studentId).status === 'not_started',
  );
  return notStarted ?? published[0] ?? null;
}

export interface ClassSummary {
  averageCompletion: number;
  averageAssignmentScore: number;
  activeThisWeek: number;
  studentsAtRisk: Array<{ student: Student; reason: string }>;
  topStudents: Student[];
  pendingSubmissions: number;
}

export function classSummary(data: AppData): ClassSummary {
  const publishedLessons = data.lessons.filter((lesson) => lesson.published);
  const classProgress = data.progress.filter((entry) =>
    data.students.some((student) => student.id === entry.studentId),
  );

  const completionValues = data.students.map((student) => {
    const completed = publishedLessons.filter(
      (lesson) =>
        data.progress.find(
          (entry) =>
            entry.lessonId === lesson.id &&
            entry.studentId === student.id &&
            entry.status === 'completed',
        ) !== undefined,
    ).length;
    return publishedLessons.length ? (completed / publishedLessons.length) * 100 : 0;
  });

  const averageCompletion = completionValues.length
    ? Math.round(completionValues.reduce((sum, value) => sum + value, 0) / completionValues.length)
    : 0;

  const passing = data.submissions.filter((submission) => submission.passed);
  const averageAssignmentScore = passing.length
    ? Math.round(passing.reduce((sum, submission) => sum + submission.score, 0) / passing.length)
    : 0;

  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const activeThisWeek = data.students.filter(
    (student) => new Date(student.lastActive).getTime() >= weekAgo,
  ).length;

  const studentsAtRisk = data.students
    .map((student) => {
      const studentProgress = classProgress.filter((entry) => entry.studentId === student.id);
      const completed = studentProgress.filter((entry) => entry.status === 'completed').length;
      const lastActive = new Date(student.lastActive).getTime();
      const daysInactive = Math.floor((Date.now() - lastActive) / (24 * 60 * 60 * 1000));
      if (daysInactive >= 6) {
        return { student, reason: `Inactive for ${daysInactive} days` };
      }
      if (completed === 0) {
        return { student, reason: 'No lesson completed yet' };
      }
      if (studentProgress.length > 0 && studentProgress.every((entry) => entry.percent < 40)) {
        return { student, reason: 'Lessons stalled below 40%' };
      }
      return null;
    })
    .filter((entry): entry is { student: Student; reason: string } => entry !== null)
    .slice(0, 4);

  const topStudents = [...data.students].sort((a, b) => b.xp - a.xp).slice(0, 5);

  const pendingSubmissions = data.assignments.filter(
    (assignment) =>
      assignment.published &&
      !data.submissions.some(
        (submission) => submission.assignmentId === assignment.id && submission.passed,
      ),
  ).length;

  return {
    averageCompletion,
    averageAssignmentScore,
    activeThisWeek,
    studentsAtRisk,
    topStudents,
    pendingSubmissions,
  };
}

export function assignmentStats(data: AppData, assignmentId: string) {
  const submissions = data.submissions.filter(
    (submission) => submission.assignmentId === assignmentId,
  );
  const uniqueStudents = new Set(submissions.map((submission) => submission.studentId));
  const passedStudents = new Set(
    submissions.filter((submission) => submission.passed).map((submission) => submission.studentId),
  );
  const averageScore = submissions.length
    ? Math.round(submissions.reduce((sum, submission) => sum + submission.score, 0) / submissions.length)
    : 0;
  return {
    attempts: submissions.length,
    students: uniqueStudents.size,
    passed: passedStudents.size,
    averageScore,
    submissions,
  };
}
