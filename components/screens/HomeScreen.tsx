'use client';

import {
  ArrowRight,
  Award,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  Clock,
  Flame,
  GraduationCap,
  Layers,
  PenTool,
  Sigma,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import { currentStudent, useAppData } from '@/lib/data/store';
import {
  classSummary,
  getLessonProgress,
  nextLesson,
  studentStats,
} from '@/lib/data/selectors';
import { navigate } from '@/lib/router';
import { formatShortDate, formatDuration } from '@/lib/utils';
import { LessonCard } from '@/components/LessonCard';
import { CodeBlock } from '@/components/CodeBlock';

export function HomeScreen() {
  const data = useAppData();
  const isTeacher = data.role === 'teacher';
  const student = currentStudent(data);
  const stats = studentStats(data, data.currentStudentId);
  const summary = classSummary(data);
  const upcoming = nextLesson(data, data.currentStudentId);
  const upcomingProgress = upcoming ? getLessonProgress(data, upcoming.id) : null;
  const published = data.lessons.filter((lesson) => lesson.published);
  const recent = (isTeacher ? data.lessons : published).slice(0, 3);
  const activity = data.activity
    .filter((event) => isTeacher || event.studentId === data.currentStudentId)
    .slice(0, 5);

  const heroCode =
    data.role === 'teacher'
      ? 'START\nINPUT A\nINPUT B\nSUM = A + B\nIF SUM > 10 THEN\n  PRINT "Great work"\nENDIF\nSTOP'
      : 'START\nINPUT N\nRESULT = 1\nFOR i = 1 TO N\n  RESULT = RESULT * i\nENDFOR\nPRINT RESULT\nSTOP';

  return (
    <div className="stack" style={{ gap: 16 }}>
      <section className="hero">
        <div className="hero-inner">
          <div className="hero-copy">
            <div className="eyebrow">
              {isTeacher ? 'TEACHER STUDIO · CLASSROOM ONLINE' : 'STUDENT LAB · INTELLIGENT PRACTICE'}
            </div>
            <h1>
              {isTeacher ? (
                <>
                  Make logic <em>visible.</em>
                </>
              ) : (
                <>
                  Build something <em>brilliant.</em>
                </>
              )}
            </h1>
            <p>
              {isTeacher
                ? 'Draw an algorithm, correct its shapes, convert it to real code and publish it as an interactive lesson — all from one studio.'
                : 'Write pseudocode, watch it run step by step, convert it to Python, C or C++, and get a tutor that nudges instead of spoils.'}
            </p>
            <div className="hero-actions">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => navigate('lab')}
              >
                <PenTool size={17} /> {isTeacher ? 'Open SmartBoard studio' : 'Open Code Lab'}
              </button>
              <button
                type="button"
                className="btn btn-lg"
                onClick={() =>
                  isTeacher
                    ? navigate('lessons')
                    : upcoming
                      ? navigate('lesson', upcoming.id)
                      : navigate('lessons')
                }
              >
                <BookOpen size={17} />
                {isTeacher ? 'Build a lesson' : 'Continue learning'}
              </button>
            </div>
            <div className="hero-meta">
              <span className="hero-meta-item">
                <BrainCircuit size={14} /> AI tutor{' '}
                {data.ai.remote ? `· ${data.ai.remote.model}` : '· on-device'}
              </span>
              <span className="hero-meta-item">
                <CheckCircle2 size={14} /> {published.length} published lessons
              </span>
              <span className="hero-meta-item">
                <Users size={14} /> {data.students.length} students
              </span>
            </div>
          </div>

          <div className="hero-visual">
            <div className="hero-code">
              <div className="hero-code-bar">
                <i />
                <i />
                <i />
                <span>{isTeacher ? 'lesson-planner.pseudo' : 'factorial.pseudo'}</span>
              </div>
              <pre>{heroCode}</pre>
            </div>
            <div className="hero-float">
              <span className="chip">
                <Sparkles size={12} /> Shapes corrected
              </span>
              <span className="chip">
                <Zap size={12} /> C · C++ · Python
              </span>
              <span className="chip">
                <CheckCircle2 size={12} /> Auto-graded
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="stat-grid stagger">
        {isTeacher ? (
          <>
            <div className="stat">
              <div className="stat-label">Students</div>
              <div className="stat-value">
                {data.students.length}
                <small>enrolled</small>
              </div>
              <div className="stat-foot up">
                <TrendingUp size={12} /> {summary.activeThisWeek} active this week
              </div>
              <span className="stat-icon">
                <Users size={16} />
              </span>
            </div>
            <div className="stat">
              <div className="stat-label">Average completion</div>
              <div className="stat-value">
                {summary.averageCompletion}
                <small>%</small>
              </div>
              <div className="stat-foot">
                <Layers size={12} /> {published.length} lessons published
              </div>
              <span className="stat-icon">
                <Target size={16} />
              </span>
            </div>
            <div className="stat">
              <div className="stat-label">Assignment average</div>
              <div className="stat-value">
                {summary.averageAssignmentScore}
                <small>%</small>
              </div>
              <div className="stat-foot">
                <Award size={12} /> {summary.pendingSubmissions} assignments awaiting a pass
              </div>
              <span className="stat-icon">
                <Award size={16} />
              </span>
            </div>
            <div className="stat accent">
              <div className="stat-label">Needs attention</div>
              <div className="stat-value">
                {summary.studentsAtRisk.length}
                <small>students</small>
              </div>
              <div className="stat-foot">
                <BrainCircuit size={12} /> Review the class pulse below
              </div>
              <span className="stat-icon">
                <Flame size={16} />
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="stat">
              <div className="stat-label">Experience</div>
              <div className="stat-value">
                {stats.xp.toLocaleString()}
                <small>XP</small>
              </div>
              <div className="stat-foot up">
                <TrendingUp size={12} /> Rank #{stats.rank} in class
              </div>
              <span className="stat-icon">
                <Zap size={16} />
              </span>
            </div>
            <div className="stat">
              <div className="stat-label">Streak</div>
              <div className="stat-value">
                {stats.streak}
                <small>days</small>
              </div>
              <div className="stat-foot">
                <Flame size={12} /> Keep the momentum going
              </div>
              <span className="stat-icon">
                <Flame size={16} />
              </span>
            </div>
            <div className="stat">
              <div className="stat-label">Lessons completed</div>
              <div className="stat-value">
                {stats.completedLessons}
                <small>/ {stats.totalLessons}</small>
              </div>
              <div className="stat-foot">
                <BookOpen size={12} /> {stats.completionPercent}% of the course
              </div>
              <span className="stat-icon">
                <BookOpen size={16} />
              </span>
            </div>
            <div className="stat accent">
              <div className="stat-label">Quiz average</div>
              <div className="stat-value">
                {stats.averageQuiz}
                <small>%</small>
              </div>
              <div className="stat-foot">
                <Target size={12} /> {stats.assignmentsPassed}/{stats.assignmentsAssigned} assignments passed
              </div>
              <span className="stat-icon">
                <Target size={16} />
              </span>
            </div>
          </>
        )}
      </div>

      <div className="quick-grid stagger">
        {(isTeacher
          ? [
              { label: 'SmartBoard', hint: 'Draw and recognise', icon: PenTool, tone: '', go: () => navigate('lab', undefined, 'board') },
              { label: 'Lesson builder', hint: 'Create and publish', icon: BookOpen, tone: 'violet', go: () => navigate('lessons') },
              { label: 'Formula studio', hint: 'Formula + increment → code', icon: Sigma, tone: 'cyan', go: () => navigate('lab', undefined, 'formula') },
              { label: 'Classroom', hint: 'Progress and roster', icon: Users, tone: 'success', go: () => navigate('classroom') },
            ]
          : [
              { label: 'Code Lab', hint: 'Run and visualise', icon: PenTool, tone: '', go: () => navigate('lab') },
              { label: 'SmartBoard', hint: 'Draw your logic', icon: BrainCircuit, tone: 'violet', go: () => navigate('lab', undefined, 'board') },
              { label: 'AI tutor', hint: 'Ask for a nudge', icon: Sparkles, tone: 'cyan', go: () => navigate('lab', undefined, 'tutor') },
              { label: 'My progress', hint: 'XP and streaks', icon: TrendingUp, tone: 'success', go: () => navigate('progress') },
            ]
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button key={item.label} type="button" className="quick-card" onClick={item.go}>
              <span className={`quick-icon ${item.tone}`}>
                <Icon size={17} />
              </span>
              <b>{item.label}</b>
              <span>{item.hint}</span>
            </button>
          );
        })}
      </div>

      <div className="two-col">
        <div className="stack" style={{ gap: 14 }}>
          <div className="section-head" style={{ marginTop: 8 }}>
            <div>
              <div className="eyebrow">{isTeacher ? 'CLASSROOM FIRST' : 'CONTINUE'}</div>
              <h2>{isTeacher ? 'Where the class is right now' : upcoming ? upcoming.title : 'All lessons complete'}</h2>
              <p>
                {isTeacher
                  ? 'A live snapshot of completion, activity and the students who need a hand.'
                  : upcoming
                    ? `Pick up where you left off · ${formatDuration(upcoming.estimatedMinutes)} left`
                    : 'You have finished every published lesson. Try a challenge in the Code Lab.'}
              </p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('lessons')}>
              All lessons <ArrowRight size={14} />
            </button>
          </div>

          {isTeacher || !upcoming ? (
            <div className="card pad" style={{ background: 'var(--gradient-brand-soft)' }}>
              <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
                <div
                  style={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 52,
                    height: 52,
                    borderRadius: 16,
                    background: 'var(--surface-solid)',
                    fontSize: 25,
                    flex: 'none',
                  }}
                >
                  {isTeacher ? '🏫' : '🚀'}
                </div>
                <div className="grow" style={{ minWidth: 0, flex: 1 }}>
                  <div className="eyebrow" style={{ fontSize: 9 }}>
                    {isTeacher ? data.classroom.name : 'Open practice'}
                  </div>
                  <h3 style={{ margin: '5px 0 4px' }}>
                    {isTeacher ? 'Class average is moving' : 'Keep experimenting'}
                  </h3>
                  <p className="tiny" style={{ maxWidth: '60ch' }}>
                    {isTeacher
                      ? `${summary.averageCompletion}% average completion · ${summary.activeThisWeek} active this week · ${summary.studentsAtRisk.length} students may need support.`
                      : 'The Code Lab is always open. Write a program, visualise it, then convert it between languages.'}
                  </p>
                  <div className="bar lg" style={{ marginTop: 10 }}>
                    <span style={{ width: `${isTeacher ? summary.averageCompletion : 100}%` }} />
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => (isTeacher ? navigate('classroom') : navigate('lab'))}
                >
                  {isTeacher ? 'Open classroom' : 'Open Code Lab'} <ArrowRight size={15} />
                </button>
              </div>
            </div>
          ) : (
            <div className="card pad" style={{ background: 'var(--gradient-brand-soft)' }}>
              <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
                <div
                  style={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 52,
                    height: 52,
                    borderRadius: 16,
                    background: 'var(--surface-solid)',
                    fontSize: 25,
                    flex: 'none',
                  }}
                >
                  {upcoming.emoji}
                </div>
                <div className="grow" style={{ minWidth: 0, flex: 1 }}>
                  <div className="eyebrow" style={{ fontSize: 9 }}>
                    {upcomingProgress?.status === 'in_progress' ? 'IN PROGRESS' : 'UP NEXT'}
                  </div>
                  <h3 style={{ margin: '5px 0 4px' }}>{upcoming.title}</h3>
                  <p className="tiny" style={{ maxWidth: '58ch' }}>
                    {upcoming.objectives[0] ?? upcoming.description}
                  </p>
                  <div className="row" style={{ marginTop: 10 }}>
                    <div className="bar lg" style={{ flex: 1 }}>
                      <span style={{ width: `${upcomingProgress?.percent ?? 0}%` }} />
                    </div>
                    <span className="bar-label">{upcomingProgress?.percent ?? 0}%</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => navigate('lesson', upcoming.id)}
                >
                  {upcomingProgress?.percent ? 'Resume' : 'Start'} <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}

          <div className="section-head" style={{ marginTop: 10 }}>
            <div>
              <div className="eyebrow muted">LIBRARY</div>
              <h2>{isTeacher ? 'Your newest lessons' : 'Recommended next'}</h2>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('lessons')}>
              Browse all <ArrowRight size={14} />
            </button>
          </div>
          <div className="lesson-grid">
            {recent.map((lesson) => (
              <LessonCard
                key={lesson.id}
                lesson={lesson}
                progress={isTeacher ? undefined : getLessonProgress(data, lesson.id)}
                showStatus={!isTeacher}
                onClick={() => navigate('lesson', lesson.id)}
              />
            ))}
          </div>
        </div>

        <div className="stack" style={{ gap: 14 }}>
          <div className="panel">
            <div className="panel-head">
              <div>
                <div className="panel-title">
                  <Clock size={16} /> {isTeacher ? 'Class activity' : 'Your activity'}
                </div>
                <div className="panel-sub">Latest learning events</div>
              </div>
            </div>
            <div style={{ padding: '4px 16px 10px' }}>
              {activity.length === 0 ? (
                <div className="empty">
                  <div className="empty-icon">
                    <Sparkles size={18} />
                  </div>
                  <b>Nothing yet</b>
                  <p>Open a lesson or the Code Lab to start your streak.</p>
                </div>
              ) : (
                <div className="list">
                  {activity.map((event) => {
                    const iconByType = {
                      lesson_completed: <CheckCircle2 size={14} />,
                      quiz_passed: <Target size={14} />,
                      assignment_submitted: <Award size={14} />,
                      xp: <Zap size={14} />,
                      lesson_started: <BookOpen size={14} />,
                    }[event.type];
                    const studentName = data.students.find((entry) => entry.id === event.studentId)?.name;
                    return (
                      <div key={event.id} className="list-item">
                        <div
                          className={`activity-icon ${
                            event.type === 'lesson_completed'
                              ? 'success'
                              : event.type === 'assignment_submitted'
                                ? 'violet'
                                : event.type === 'xp'
                                  ? 'cyan'
                                  : ''
                          }`}
                        >
                          {iconByType}
                        </div>
                        <div className="grow">
                          <b>{event.message}</b>
                          <span>
                            {isTeacher && studentName ? `${studentName} · ` : ''}
                            {formatShortDate(event.at)}
                          </span>
                        </div>
                        {event.xp > 0 ? <span className="badge success">+{event.xp} XP</span> : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {isTeacher ? (
            <div className="panel">
              <div className="panel-head">
                <div>
                  <div className="panel-title">
                    <Flame size={16} /> Needs attention
                  </div>
                  <div className="panel-sub">Students to check in with</div>
                </div>
              </div>
              <div style={{ padding: 14 }}>
                {summary.studentsAtRisk.length === 0 ? (
                  <div className="notice">
                    <CheckCircle2 size={15} /> Everyone is on track this week.
                  </div>
                ) : (
                  <div className="risk-list">
                    {summary.studentsAtRisk.map(({ student: atRisk, reason }) => (
                      <div key={atRisk.id} className="risk-item">
                        <span className="avatar sm" aria-hidden="true">
                          {atRisk.name.slice(0, 1)}
                        </span>
                        <div className="grow">
                          <b>{atRisk.name}</b>
                          <span>{reason}</span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => navigate('classroom')}
                        >
                          View
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="panel">
              <div className="panel-head">
                <div>
                  <div className="panel-title">
                    <GraduationCap size={16} /> Class leaderboard
                  </div>
                  <div className="panel-sub">Top learners this term</div>
                </div>
              </div>
              <div style={{ padding: '6px 16px 12px' }}>
                {summary.topStudents.map((entry, index) => (
                  <div key={entry.id} className="leader">
                    <span className={`rank${index === 0 ? ' top' : ''}`}>{index + 1}</span>
                    <span className="avatar sm" aria-hidden="true">
                      {entry.name.slice(0, 1)}
                    </span>
                    <div className="grow">
                      <b>{entry.id === data.currentStudentId ? `${entry.name} (you)` : entry.name}</b>
                      <span>{entry.streak} day streak</span>
                    </div>
                    <span className="xp">{entry.xp.toLocaleString()} XP</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="panel">
            <div className="panel-head">
              <div>
                <div className="panel-title">
                  <CodeBlockIcon /> Today’s snippet
                </div>
                <div className="panel-sub">A tiny algorithm to think about</div>
              </div>
            </div>
            <div style={{ padding: 12 }}>
              <CodeBlock
                code={'START\nINPUT N\nIF N % 2 = 0 THEN\n  PRINT "Even"\nELSE\n  PRINT "Odd"\nENDIF\nSTOP'}
                language="pseudocode"
                title="even-or-odd.pseudo"
                maxHeight={170}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CodeBlockIcon() {
  return <Layers size={16} />;
}

export function DashboardGreeting() {
  const data = useAppData();
  const student = currentStudent(data);
  return (
    <p>
      {data.role === 'teacher' ? 'Welcome back' : 'Hi'}, {data.role === 'teacher' ? data.teacher.name.split(' ')[0] : student.name.split(' ')[0]}
    </p>
  );
}
