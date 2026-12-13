'use client';

import {
  Activity,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { currentStudent, useAppData } from '@/lib/data/store';
import { classSummary, getLessonProgress, studentStats } from '@/lib/data/selectors';
import { navigate } from '@/lib/router';
import { formatShortDate } from '@/lib/utils';
import { ProgressRing } from '@/components/ProgressRing';

export function ProgressScreen() {
  const data = useAppData();
  const isTeacher = data.role === 'teacher';
  const student = currentStudent(data);
  const stats = studentStats(data, data.currentStudentId);
  const summary = classSummary(data);
  const published = data.lessons.filter((lesson) => lesson.published);

  const quizChart = published
    .map((lesson) => {
      const record = data.progress.find(
        (entry) => entry.lessonId === lesson.id && entry.studentId === data.currentStudentId,
      );
      const scores = record ? Object.values(record.quizScores) : [];
      const value = scores.length
        ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
        : 0;
      return { lesson, value };
    })
    .filter((entry) => entry.value > 0);

  const passed = new Set(
    data.submissions
      .filter((submission) => submission.studentId === data.currentStudentId && submission.passed)
      .map((submission) => submission.assignmentId),
  );
  const assignmentPercent = stats.assignmentsAssigned
    ? Math.round((passed.size / stats.assignmentsAssigned) * 100)
    : 0;

  const activity = data.activity
    .filter((event) => event.studentId === data.currentStudentId)
    .slice(0, 8);

  if (isTeacher) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <div className="lab-head">
          <div>
            <div className="eyebrow">CLASS ANALYTICS</div>
            <h1>Learning progress</h1>
            <p>Completion, assessment health and effort across {data.students.length} learners.</p>
          </div>
          <button type="button" className="btn" onClick={() => navigate('classroom')}>
            <Users size={15} /> Open classroom
          </button>
        </div>

        <div className="stat-grid" style={{ marginTop: 0 }}>
          <div className="stat">
            <div className="stat-label">Average completion</div>
            <div className="stat-value">
              {summary.averageCompletion}
              <small>%</small>
            </div>
            <div className="stat-foot">
              <TrendingUp size={12} /> Across published lessons
            </div>
          </div>
          <div className="stat">
            <div className="stat-label">Active this week</div>
            <div className="stat-value">
              {summary.activeThisWeek}
              <small>/ {data.students.length}</small>
            </div>
            <div className="stat-foot">Recent activity</div>
          </div>
          <div className="stat">
            <div className="stat-label">Assignment average</div>
            <div className="stat-value">
              {summary.averageAssignmentScore}
              <small>%</small>
            </div>
            <div className="stat-foot">Passing submissions</div>
          </div>
          <div className="stat accent">
            <div className="stat-label">Submissions</div>
            <div className="stat-value">{data.submissions.length}</div>
            <div className="stat-foot">Across the term</div>
          </div>
        </div>

        <div className="two-col">
          <div className="panel">
            <div className="panel-head">
              <div>
                <div className="panel-title">
                  <BookOpen size={16} /> Lesson completion
                </div>
                <div className="panel-sub">How far the class has moved through each lesson</div>
              </div>
            </div>
            <div className="panel-body stack" style={{ gap: 14 }}>
              {published.map((lesson) => {
                const completed = data.progress.filter(
                  (entry) => entry.lessonId === lesson.id && entry.status === 'completed',
                ).length;
                const percent = data.students.length
                  ? Math.round((completed / data.students.length) * 100)
                  : 0;
                return (
                  <div key={lesson.id}>
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 5 }}>
                      <span className="tiny" style={{ fontWeight: 700, color: 'var(--text)' }}>
                        {lesson.emoji} {lesson.title}
                      </span>
                      <span className="tiny">
                        {completed}/{data.students.length} · {percent}%
                      </span>
                    </div>
                    <div className="bar">
                      <span style={{ width: `${percent}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="stack" style={{ gap: 14 }}>
            <div className="panel">
              <div className="panel-head">
                <div>
                  <div className="panel-title">
                    <Trophy size={16} /> Top learners
                  </div>
                </div>
              </div>
              <div style={{ padding: '6px 16px 10px' }}>
                {summary.topStudents.map((entry, index) => (
                  <div key={entry.id} className="leader">
                    <span className={`rank${index === 0 ? ' top' : ''}`}>{index + 1}</span>
                    <div className="grow">
                      <b>{entry.name}</b>
                      <span>{entry.streak} day streak</span>
                    </div>
                    <span className="xp">{entry.xp.toLocaleString()} XP</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="panel">
              <div className="panel-head">
                <div>
                  <div className="panel-title">
                    <Flame size={16} /> Needs attention
                  </div>
                </div>
              </div>
              <div className="panel-body">
                {summary.studentsAtRisk.length === 0 ? (
                  <div className="notice">
                    <CheckCircle2 size={15} /> Everyone is on track.
                  </div>
                ) : (
                  <div className="risk-list">
                    {summary.studentsAtRisk.map(({ student: atRisk, reason }) => (
                      <div key={atRisk.id} className="risk-item">
                        <div className="grow">
                          <b>{atRisk.name}</b>
                          <span>{reason}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="lab-head">
        <div>
          <div className="eyebrow">YOUR LEARNING</div>
          <h1>My progress</h1>
          <p>
            {student.name} · {stats.completedLessons} of {stats.totalLessons} lessons complete
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => navigate('lessons')}>
          <BookOpen size={15} /> Continue learning
        </button>
      </div>

      <section className="progress-hero">
        <ProgressRing value={stats.completionPercent} size={128} caption="course" />
        <div className="grow">
          <div className="row" style={{ gap: 7 }}>
            <span className="badge brand">
              <Trophy size={11} /> Rank #{stats.rank}
            </span>
            <span className="badge violet">
              <Flame size={11} /> {stats.streak} day streak
            </span>
            <span className="badge cyan">
              <Zap size={11} /> {stats.xp.toLocaleString()} XP
            </span>
          </div>
          <h2 style={{ margin: '10px 0 6px', fontSize: 22 }}>
            {stats.completionPercent >= 100
              ? 'Course complete — go build something.'
              : stats.completionPercent >= 50
                ? 'More than halfway there.'
                : 'Every expert started with one loop.'}
          </h2>
          <p className="tiny" style={{ maxWidth: '58ch' }}>
            {stats.minutesLearned} minutes of focused practice, {stats.challengeXp} XP earned from coding
            challenges. Keep the streak alive with a short session today.
          </p>
          <div className="row" style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('lab')}>
              <Sparkles size={13} /> Practise in the Lab
            </button>
            <button type="button" className="btn btn-sm" onClick={() => navigate('assignments')}>
              <Award size={13} /> Assignments
            </button>
          </div>
        </div>
        <div className="ring-row">
          <div className="stat-inline">
            <div>
              <b>{stats.averageQuiz}%</b>
              <span>quiz average</span>
            </div>
            <div>
              <b>{stats.assignmentsPassed}</b>
              <span>assignments</span>
            </div>
          </div>
        </div>
      </section>

      <div className="stat-grid" style={{ marginTop: 0 }}>
        <div className="stat">
          <div className="stat-label">Lessons</div>
          <div className="stat-value">
            {stats.completedLessons}
            <small>/ {stats.totalLessons}</small>
          </div>
          <div className="stat-foot">
            <BookOpen size={12} /> {stats.completionPercent}% complete
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Quiz average</div>
          <div className="stat-value">
            {stats.averageQuiz}
            <small>%</small>
          </div>
          <div className="stat-foot">
            <Target size={12} /> Across completed checks
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Assignments passed</div>
          <div className="stat-value">
            {stats.assignmentsPassed}
            <small>/ {stats.assignmentsAssigned}</small>
          </div>
          <div className="stat-foot">
            <CheckCircle2 size={12} /> {assignmentPercent}% pass rate
          </div>
        </div>
        <div className="stat accent">
          <div className="stat-label">Time learned</div>
          <div className="stat-value">
            {stats.minutesLearned}
            <small>min</small>
          </div>
          <div className="stat-foot">
            <Clock size={12} /> Focused practice
          </div>
        </div>
      </div>

      <div className="two-col">
        <div className="stack" style={{ gap: 14 }}>
          <div className="panel">
            <div className="panel-head">
              <div>
                <div className="panel-title">
                  <BookOpen size={16} /> Course progress
                </div>
                <div className="panel-sub">Every published lesson</div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('lessons')}>
                <Eye size={13} /> Library
              </button>
            </div>
            <div className="panel-body stack" style={{ gap: 13 }}>
              {published.map((lesson) => {
                const progress = getLessonProgress(data, lesson.id);
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    style={{ textAlign: 'left', width: '100%' }}
                    onClick={() => navigate('lesson', lesson.id)}
                  >
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 5 }}>
                      <span className="tiny" style={{ fontWeight: 700, color: 'var(--text)' }}>
                        {lesson.emoji} {lesson.title}
                      </span>
                      <span className="tiny">
                        {progress.percent}%{progress.status === 'completed' ? ' · done' : ''}
                      </span>
                    </div>
                    <div className={`bar${progress.status === 'completed' ? ' success' : ''}`}>
                      <span style={{ width: `${progress.percent}%` }} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <div>
                <div className="panel-title">
                  <Activity size={16} /> Recent activity
                </div>
              </div>
            </div>
            <div style={{ padding: '4px 16px 10px' }}>
              {activity.length === 0 ? (
                <div className="empty">
                  <div className="empty-icon">
                    <Activity size={18} />
                  </div>
                  <b>No activity yet</b>
                  <p>Start a lesson to see your timeline here.</p>
                </div>
              ) : (
                <div className="list">
                  {activity.map((event) => (
                    <div key={event.id} className="list-item">
                      <div className="activity-icon">
                        {event.type === 'lesson_completed' ? (
                          <CheckCircle2 size={14} />
                        ) : event.type === 'quiz_passed' ? (
                          <Target size={14} />
                        ) : event.type === 'assignment_submitted' ? (
                          <Award size={14} />
                        ) : (
                          <Zap size={14} />
                        )}
                      </div>
                      <div className="grow">
                        <b>{event.message}</b>
                        <span>{formatShortDate(event.at)}</span>
                      </div>
                      {event.xp > 0 ? <span className="badge success">+{event.xp} XP</span> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="stack" style={{ gap: 14 }}>
          <div className="panel">
            <div className="panel-head">
              <div>
                <div className="panel-title">
                  <Target size={16} /> Quiz scores
                </div>
                <div className="panel-sub">Average per lesson</div>
              </div>
            </div>
            <div className="panel-body">
              {quizChart.length === 0 ? (
                <div className="empty">
                  <div className="empty-icon">
                    <Target size={18} />
                  </div>
                  <b>No quiz data yet</b>
                  <p>Answer a quick check inside a lesson.</p>
                </div>
              ) : (
                <div className="chart">
                  {quizChart.map((entry) => (
                    <div className="chart-col" key={entry.lesson.id}>
                      <div
                        className="chart-bar"
                        style={{ height: `${Math.max(6, entry.value)}%` }}
                        title={`${entry.lesson.title}: ${entry.value}%`}
                      />
                      <span className="chart-label">{entry.value}%</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="divider" style={{ margin: '14px 0' }} />
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="tiny">Assignments passed</span>
                <b style={{ fontSize: 13 }}>{assignmentPercent}%</b>
              </div>
              <div className="bar" style={{ marginTop: 6 }}>
                <span style={{ width: `${assignmentPercent}%` }} />
              </div>
              <div className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
                <span className="tiny">Lesson completion</span>
                <b style={{ fontSize: 13 }}>{stats.completionPercent}%</b>
              </div>
              <div className="bar" style={{ marginTop: 6 }}>
                <span style={{ width: `${stats.completionPercent}%` }} />
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <div>
                <div className="panel-title">
                  <Trophy size={16} /> Class leaderboard
                </div>
              </div>
            </div>
            <div style={{ padding: '6px 16px 10px' }}>
              {summary.topStudents.map((entry, index) => {
                const isMe = entry.id === data.currentStudentId;
                return (
                  <div key={entry.id} className="leader" style={isMe ? { background: 'var(--brand-soft)', borderRadius: 9, paddingInline: 6 } : undefined}>
                    <span className={`rank${index === 0 ? ' top' : ''}`}>{index + 1}</span>
                    <div className="grow">
                      <b>
                        {entry.name}
                        {isMe ? ' (you)' : ''}
                      </b>
                      <span>{entry.streak} day streak</span>
                    </div>
                    <span className="xp">{entry.xp.toLocaleString()} XP</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
