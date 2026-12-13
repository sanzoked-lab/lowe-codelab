'use client';

import { useMemo, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Crown,
  FileCode2,
  GraduationCap,
  Megaphone,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { actions, currentStudent, useAppData } from '@/lib/data/store';
import { classSummary, studentStats } from '@/lib/data/selectors';
import { navigate } from '@/lib/router';
import { copyText, formatShortDate } from '@/lib/utils';
import { Avatar } from '@/components/ui/Avatar';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';

export function ClassroomScreen() {
  const data = useAppData();
  const toast = useToast();
  const isTeacher = data.role === 'teacher';
  const student = currentStudent(data);
  const summary = classSummary(data);
  const published = data.lessons.filter((lesson) => lesson.published);
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [className, setClassName] = useState(data.classroom.name);
  const [description, setDescription] = useState(data.classroom.description);
  const [announcement, setAnnouncement] = useState(data.classroom.announcement);

  const rows = useMemo(
    () =>
      data.students
        .map((entry) => {
          const record = data.progress.filter((progress) => progress.studentId === entry.id);
          const completed = published.filter(
            (lesson) => record.find((progress) => progress.lessonId === lesson.id)?.status === 'completed',
          ).length;
          const quizzes = record.flatMap((progress) => Object.values(progress.quizScores));
          const quizAverage = quizzes.length
            ? Math.round(quizzes.reduce((sum, value) => sum + value, 0) / quizzes.length)
            : 0;
          return {
            student: entry,
            completed,
            quizAverage,
            percent: published.length ? Math.round((completed / published.length) * 100) : 0,
          };
        })
        .sort((a, b) => b.student.xp - a.student.xp),
    [data.progress, data.students, published],
  );

  const studentSummary = studentStats(data, data.currentStudentId);
  const removedStudent = data.students.find((entry) => entry.id === removeId);
  const myRow = rows.find((row) => row.student.id === data.currentStudentId);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="lab-head">
        <div>
          <div className="eyebrow">{isTeacher ? 'CLASSROOM MANAGEMENT' : 'YOUR CLASS'}</div>
          <h1>{isTeacher ? 'Classroom' : data.classroom.name}</h1>
          <p>
            {isTeacher
              ? 'Roster, join code, announcements and live progress for every learner.'
              : `Taught by ${data.teacher.name} · ${data.students.length} classmates`}
          </p>
        </div>
        {isTeacher ? (
          <div className="row">
            <button
              type="button"
              className="btn"
              onClick={() => {
                setClassName(data.classroom.name);
                setDescription(data.classroom.description);
                setAnnouncement(data.classroom.announcement);
                setEditOpen(true);
              }}
            >
              <Megaphone size={15} /> Edit class
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
              <UserPlus size={16} /> Add student
            </button>
          </div>
        ) : (
          <button type="button" className="btn" onClick={() => navigate('progress')}>
            <Award size={15} /> My progress
          </button>
        )}
      </div>

      <section className="class-banner">
        <div
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 58,
            height: 58,
            borderRadius: 18,
            background: 'var(--surface-solid)',
            fontSize: 27,
            flex: 'none',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          🏫
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="row" style={{ gap: 6 }}>
            <span className="badge brand">{isTeacher ? 'Teacher view' : 'Student view'}</span>
            <span className="badge">
              <Users size={11} /> {data.students.length} students
            </span>
          </div>
          <h2 style={{ margin: '6px 0 4px', fontSize: 20 }}>{data.classroom.name}</h2>
          <p className="tiny">{data.classroom.description}</p>
        </div>
        <div className="join-code">
          <div>
            <span>Join code</span>
            <b>{data.classroom.joinCode}</b>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Copy join code"
            onClick={async () => {
              const ok = await copyText(data.classroom.joinCode);
              toast({ title: ok ? 'Join code copied' : 'Copy failed', tone: ok ? 'success' : 'error' });
            }}
          >
            <Copy size={15} />
          </button>
          {isTeacher ? (
            <button
              type="button"
              className="icon-btn"
              aria-label="Regenerate join code"
              onClick={() => {
                const code = actions.regenerateJoinCode();
                toast({ title: 'New join code created', message: code, tone: 'success' });
              }}
            >
              <RefreshCw size={15} />
            </button>
          ) : null}
        </div>
      </section>

      <div className="stat-grid" style={{ marginTop: 0 }}>
        {isTeacher ? (
          <>
            <div className="stat">
              <div className="stat-label">Average completion</div>
              <div className="stat-value">
                {summary.averageCompletion}
                <small>%</small>
              </div>
              <div className="stat-foot">
                <GraduationCap size={12} /> Course-wide
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Active this week</div>
              <div className="stat-value">
                {summary.activeThisWeek}
                <small>/ {data.students.length}</small>
              </div>
              <div className="stat-foot">Based on last activity</div>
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
              <div className="stat-label">Needs attention</div>
              <div className="stat-value">{summary.studentsAtRisk.length}</div>
              <div className="stat-foot">Inactive or stalled learners</div>
            </div>
          </>
        ) : (
          <>
            <div className="stat">
              <div className="stat-label">Class completion</div>
              <div className="stat-value">
                {summary.averageCompletion}
                <small>%</small>
              </div>
              <div className="stat-foot">Average across the class</div>
            </div>
            <div className="stat">
              <div className="stat-label">Your lessons</div>
              <div className="stat-value">
                {studentSummary.completedLessons}
                <small>/ {published.length}</small>
              </div>
              <div className="stat-foot">Completed</div>
            </div>
            <div className="stat">
              <div className="stat-label">Your rank</div>
              <div className="stat-value">
                #{studentSummary.rank}
                <small>/ {data.students.length}</small>
              </div>
              <div className="stat-foot">By experience points</div>
            </div>
            <div className="stat accent">
              <div className="stat-label">Your XP</div>
              <div className="stat-value">{studentSummary.xp.toLocaleString()}</div>
              <div className="stat-foot">{studentSummary.streak} day streak</div>
            </div>
          </>
        )}
      </div>

      <div className="two-col">
        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">
                <Users size={16} /> {isTeacher ? 'Roster' : 'Class leaderboard'}
              </div>
              <div className="panel-sub">
                {isTeacher ? 'Sorted by experience points' : 'You are highlighted'}
              </div>
            </div>
            {isTeacher ? (
              <button type="button" className="btn btn-sm" onClick={() => setAddOpen(true)}>
                <Plus size={13} /> Add
              </button>
            ) : null}
          </div>
          <div className="roster-head">
            <span className="grow">Student</span>
            <span className="col">XP</span>
            <span className="col">Lessons</span>
            <span className="col">Quiz</span>
            {isTeacher ? <span className="col" /> : null}
          </div>
          <div className="roster">
            {rows.map((row, index) => {
              const isMe = !isTeacher && row.student.id === data.currentStudentId;
              return (
                <div
                  className="roster-row"
                  key={row.student.id}
                  style={isMe ? { background: 'var(--brand-soft)' } : undefined}
                >
                  <Avatar name={row.student.name} tone={row.student.avatarColor} />
                  <div className="grow">
                    <b>
                      {row.student.name}
                      {isMe ? ' (you)' : ''}
                    </b>
                    <span>
                      {isTeacher
                        ? `Last active ${formatShortDate(row.student.lastActive)}`
                        : index === 0
                          ? 'Top of the class'
                          : `${row.student.streak} day streak`}
                    </span>
                  </div>
                  <span className="num col" style={{ width: 74, textAlign: 'right' }}>
                    {row.student.xp.toLocaleString()}
                  </span>
                  <span className="num col" style={{ width: 74, textAlign: 'right' }}>
                    {row.completed}/{published.length}
                  </span>
                  <span className="num col" style={{ width: 74, textAlign: 'right' }}>
                    {row.quizAverage}%
                  </span>
                  {isTeacher ? (
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      onClick={() => setRemoveId(row.student.id)}
                      aria-label={`Remove ${row.student.name}`}
                      disabled={row.student.id === data.currentStudentId}
                    >
                      <Trash2 size={14} />
                    </button>
                  ) : null}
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
                  <Megaphone size={16} /> Announcement
                </div>
                <div className="panel-sub">From {data.teacher.name}</div>
              </div>
            </div>
            <div className="panel-body">
              <p className="tiny" style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--text-soft)' }}>
                {data.classroom.announcement || 'No announcement yet.'}
              </p>
            </div>
          </div>

          {isTeacher ? (
            <>
              <div className="panel">
                <div className="panel-head">
                  <div>
                    <div className="panel-title">
                      <Award size={16} /> Needs attention
                    </div>
                    <div className="panel-sub">Check in with these learners</div>
                  </div>
                </div>
                <div className="panel-body">
                  {summary.studentsAtRisk.length === 0 ? (
                    <div className="notice">
                      <Check size={15} /> Everyone is on track.
                    </div>
                  ) : (
                    <div className="risk-list">
                      {summary.studentsAtRisk.map(({ student: atRisk, reason }) => (
                        <div key={atRisk.id} className="risk-item">
                          <Avatar name={atRisk.name} tone={atRisk.avatarColor} size="sm" />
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

              <div className="panel">
                <div className="panel-head">
                  <div>
                    <div className="panel-title">
                      <FileCode2 size={16} /> Assignment health
                    </div>
                  </div>
                </div>
                <div style={{ padding: '4px 16px 10px' }}>
                  {data.assignments
                    .filter((assignment) => assignment.published)
                    .slice(0, 4)
                    .map((assignment) => {
                      const passed = new Set(
                        data.submissions
                          .filter((submission) => submission.assignmentId === assignment.id && submission.passed)
                          .map((submission) => submission.studentId),
                      ).size;
                      const percent = data.students.length
                        ? Math.round((passed / data.students.length) * 100)
                        : 0;
                      return (
                        <button
                          key={assignment.id}
                          type="button"
                          className="list-item"
                          style={{ width: '100%', textAlign: 'left' }}
                          onClick={() => navigate('assignment', assignment.id)}
                        >
                          <div className="grow">
                            <b>{assignment.title}</b>
                            <span>
                              {passed}/{data.students.length} passed
                            </span>
                          </div>
                          <div style={{ width: 90 }}>
                            <div className="bar">
                              <span style={{ width: `${percent}%` }} />
                            </div>
                          </div>
                          <span className="tiny">{percent}%</span>
                        </button>
                      );
                    })}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="panel">
                <div className="panel-head">
                  <div>
                    <div className="panel-title">
                      <Crown size={16} /> Top learners
                    </div>
                  </div>
                </div>
                <div style={{ padding: '6px 16px 10px' }}>
                  {summary.topStudents.map((entry, index) => (
                    <div key={entry.id} className="leader">
                      <span className={`rank${index === 0 ? ' top' : ''}`}>{index + 1}</span>
                      <Avatar name={entry.name} tone={entry.avatarColor} size="sm" />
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
                  <div className="panel-title">
                    <GraduationCap size={16} /> Your standing
                  </div>
                </div>
                <div className="panel-body">
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="tiny">Course completion</span>
                    <b style={{ fontSize: 13 }}>{myRow?.percent ?? 0}%</b>
                  </div>
                  <div className="bar lg" style={{ marginTop: 6 }}>
                    <span style={{ width: `${myRow?.percent ?? 0}%` }} />
                  </div>
                  <p className="tiny" style={{ marginTop: 10 }}>
                    {studentSummary.completedLessons} of {published.length} lessons complete.{' '}
                    {studentSummary.assignmentsPassed} assignments passed.
                  </p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('lessons')}>
                    Continue a lesson
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add a student"
        subtitle="They join this local demo classroom immediately."
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (!name.trim()) {
                  toast({ title: 'Enter a name', tone: 'error' });
                  return;
                }
                actions.addStudent(name, email);
                toast({ title: `${name.trim()} added to the class`, tone: 'success' });
                setName('');
                setEmail('');
                setAddOpen(false);
              }}
            >
              <UserPlus size={15} /> Add student
            </button>
          </>
        }
      >
        <div className="stack" style={{ gap: 10 }}>
          <div className="field">
            <label className="field-label" htmlFor="student-name">
              Full name
            </label>
            <input
              id="student-name"
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Ada Lovelace"
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="student-email">
              Email (optional)
            </label>
            <input
              id="student-email"
              className="input"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="ada@codelab.school"
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit classroom"
        subtitle="These details appear for every student."
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setEditOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                actions.updateClassroom({ name: className, description, announcement });
                setEditOpen(false);
                toast({ title: 'Classroom updated', tone: 'success' });
              }}
            >
              Save changes
            </button>
          </>
        }
      >
        <div className="stack" style={{ gap: 10 }}>
          <div className="field">
            <label className="field-label" htmlFor="class-name">
              Class name
            </label>
            <input id="class-name" className="input" value={className} onChange={(event) => setClassName(event.target.value)} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="class-desc">
              Description
            </label>
            <textarea
              id="class-desc"
              className="textarea"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="class-announcement">
              Announcement
            </label>
            <textarea
              id="class-announcement"
              className="textarea"
              value={announcement}
              onChange={(event) => setAnnouncement(event.target.value)}
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={removeId !== null}
        onClose={() => setRemoveId(null)}
        title={`Remove ${removedStudent?.name ?? 'student'}?`}
        subtitle="Their submissions and progress will be deleted from this device."
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setRemoveId(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                if (removeId) actions.removeStudent(removeId);
                setRemoveId(null);
                toast({ title: 'Student removed', tone: 'success' });
              }}
            >
              <Trash2 size={15} /> Remove
            </button>
          </>
        }
      >
        <p className="tiny">This keeps the classroom small during a demo. Nothing is uploaded anywhere.</p>
      </Modal>
    </div>
  );
}

