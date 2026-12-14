'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CalendarDays,
  CheckCircle2,
  Clock,
  Code2,
  Eye,
  FileQuestion,
  Info,
  Pencil,
  Play,
  RotateCcw,
  Send,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { actions, useAppData } from '@/lib/data/store';
import { assignmentStats, bestSubmission } from '@/lib/data/selectors';
import { navigate } from '@/lib/router';
import { copyText, formatDate, formatShortDate } from '@/lib/utils';
import type { Assignment, Submission } from '@/lib/data/types';
import { parse } from '@/lib/lang';
import { gradeProgram } from '@/lib/runtime/grade';
import { gradeAssignmentOnServer } from '@/lib/cloud/client';
import { useCloud } from '@/lib/cloud/store';
import type { GradeResult } from '@/lib/runtime/types';
import { CodeEditor } from '@/components/CodeEditor';
import { CodeBlock } from '@/components/CodeBlock';
import { AssignmentBuilder } from '@/components/AssignmentBuilder';
import { Modal } from '@/components/ui/Modal';
import { Avatar } from '@/components/ui/Avatar';
import { useToast } from '@/components/ui/Toast';

export function AssignmentScreen({ assignmentId }: { assignmentId: string }) {
  const data = useAppData();
  const cloud = useCloud();
  const toast = useToast();
  const assignment = data.assignments.find((entry) => entry.id === assignmentId) ?? null;
  const isTeacher = data.role === 'teacher';
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editing, setEditing] = useState<Assignment | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [viewing, setViewing] = useState<Submission | null>(null);

  if (!assignment) {
    return (
      <div className="panel">
        <div className="empty">
          <div className="empty-icon">
            <FileQuestion size={22} />
          </div>
          <b>Assignment not found</b>
          <p>It may have been deleted or the link is incomplete.</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('assignments')}>
            Back to assignments
          </button>
        </div>
      </div>
    );
  }

  const attempts = data.submissions
    .filter(
      (submission) =>
        submission.assignmentId === assignment.id &&
        (isTeacher ? true : submission.studentId === data.currentStudentId),
    )
    .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

  const best = bestSubmission(data, assignment.id, data.currentStudentId);
  const stats = assignmentStats(data, assignment.id);
  const linkedLesson = assignment.lessonId
    ? data.lessons.find((lesson) => lesson.id === assignment.lessonId)
    : null;

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('assignments')}>
          <ArrowLeft size={15} /> All assignments
        </button>
        {isTeacher ? (
          <div className="row">
            <span className={`badge ${assignment.published ? 'success' : 'warning'}`}>
              {assignment.published ? 'Published' : 'Draft'}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                actions.setAssignmentPublished(assignment.id, !assignment.published);
                toast({
                  title: assignment.published ? 'Assignment unpublished' : 'Assignment published',
                  tone: 'success',
                });
              }}
            >
              <Eye size={14} /> {assignment.published ? 'Unpublish' : 'Publish'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setEditing(structuredClone(assignment));
                setBuilderOpen(true);
              }}
            >
              <Pencil size={14} /> Edit
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteOpen(true)}>
              <Trash2 size={14} />
            </button>
          </div>
        ) : (
          <div className="row">
            <span className="badge">{assignment.language}</span>
            <span className="badge violet">
              <Award size={11} /> {assignment.xp} XP
            </span>
          </div>
        )}
      </div>

      <header className="lesson-hero">
        <div className="lesson-hero-emoji">📝</div>
        <div className="lesson-hero-copy">
          <div className="row" style={{ gap: 7 }}>
            <span className="badge brand">Assignment</span>
            <span className="badge">{assignment.language}</span>
            {assignment.dueAt ? (
              <span className="badge warning">
                <CalendarDays size={11} /> Due {formatShortDate(assignment.dueAt)}
              </span>
            ) : null}
            {best?.passed ? (
              <span className="badge success">
                <CheckCircle2 size={11} /> Passed {best.score}%
              </span>
            ) : null}
          </div>
          <h1>{assignment.title}</h1>
          <p>{assignment.brief}</p>
          <div className="lesson-hero-meta">
            <span className="chip">
              <FileQuestion size={12} /> {assignment.tests.length} tests
            </span>
            <span className="chip">
              <Award size={12} /> {assignment.xp} XP
            </span>
            {linkedLesson ? (
              <button
                type="button"
                className="chip"
                onClick={() => navigate('lesson', linkedLesson.id)}
                style={{ cursor: 'pointer' }}
              >
                <Code2 size={12} /> Lesson: {linkedLesson.title}
              </button>
            ) : null}
          </div>
        </div>
        {isTeacher ? (
          <div className="stat-inline">
            <div>
              <b>{stats.submissions.length}</b>
              <span>submissions</span>
            </div>
            <div>
              <b>{stats.passed}</b>
              <span>passed</span>
            </div>
            <div>
              <b>{stats.averageScore}%</b>
              <span>average</span>
            </div>
          </div>
        ) : (
          <div style={{ textAlign: 'center' }}>
            <span className={`score-ring${best?.passed ? '' : ' fail'}`} style={{ '--score': best?.score ?? 0 } as React.CSSProperties}>
              <span>{best?.score ?? 0}%</span>
            </span>
            <div className="tiny" style={{ marginTop: 5 }}>
              best score
            </div>
          </div>
        )}
      </header>

      {isTeacher ? (
        <TeacherAssignment
          assignment={assignment}
          attempts={attempts}
          onView={setViewing}
        />
      ) : (
        <StudentAssignment assignment={assignment} attempts={attempts} />
      )}

      <AssignmentBuilder
        open={builderOpen}
        assignment={editing}
        onClose={() => {
          setBuilderOpen(false);
          setEditing(null);
        }}
      />

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete this assignment?"
        subtitle="Student submissions for this assignment will also be removed."
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setDeleteOpen(false)}>
              Keep it
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                actions.deleteAssignment(assignment.id);
                setDeleteOpen(false);
                toast({ title: 'Assignment deleted', tone: 'success' });
                navigate('assignments');
              }}
            >
              <Trash2 size={15} /> Delete assignment
            </button>
          </>
        }
      >
        <p className="tiny">“{assignment.title}” has {assignment.tests.length} test cases.</p>
      </Modal>

      <Modal
        open={viewing !== null}
        onClose={() => setViewing(null)}
        wide
        title={viewing ? `${data.students.find((student) => student.id === viewing.studentId)?.name ?? 'Student'} · ${viewing.score}%` : 'Submission'}
        subtitle={viewing ? formatDate(viewing.submittedAt) + ` · attempt ${viewing.attempt}` : undefined}
        footer={
          <button type="button" className="btn" onClick={() => setViewing(null)}>
            Close
          </button>
        }
      >
        {viewing ? (
          <div className="stack" style={{ gap: 10 }}>
            <CodeBlock code={viewing.code} language={assignment.language} title="submission" maxHeight={360} />
            {viewing.outcomes.length > 0 ? (
              <div className="test-list">
                {viewing.outcomes.map((outcome) => (
                  <div key={outcome.testId} className={`test-case ${outcome.passed ? 'pass' : 'fail'}`}>
                    {outcome.passed ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                    <div>
                      <b>{outcome.name}</b>
                      <span>{outcome.message}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="tiny">No per-test detail was stored for this attempt.</p>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function TeacherAssignment({
  assignment,
  attempts,
  onView,
}: {
  assignment: Assignment;
  attempts: Submission[];
  onView: (submission: Submission) => void;
}) {
  const data = useAppData();

  return (
    <div className="two-col">
      <div className="stack" style={{ gap: 14 }}>
        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">
                <FileQuestion size={16} /> Test cases
              </div>
              <div className="panel-sub">Auto-grading contract for this assignment</div>
            </div>
          </div>
          <div className="panel-body">
            <div className="test-list">
              {assignment.tests.map((test) => (
                <div key={test.id} className="test-case pending" style={{ background: 'var(--surface-2)' }}>
                  <FileQuestion size={14} />
                  <div>
                    <b>
                      {test.name} {test.hidden ? <span className="badge">hidden</span> : null}
                    </b>
                    <span>
                      input {test.inputs.length ? test.inputs.join(', ') : 'none'} →{' '}
                      {test.expectedOutput.join(' / ') || '(no output)'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">
                <Code2 size={16} /> Starter code
              </div>
              <div className="panel-sub">What students see on open</div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                await copyText(assignment.starterCode);
              }}
            >
              Copy
            </button>
          </div>
          <div style={{ padding: 12 }}>
            <CodeBlock code={assignment.starterCode} language={assignment.language} title="starter" maxHeight={300} />
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">
              <Users size={16} /> Submissions
            </div>
            <div className="panel-sub">
              {attempts.length} attempts · {new Set(attempts.map((attempt) => attempt.studentId)).size} students
            </div>
          </div>
        </div>
        <div style={{ padding: '4px 16px 10px' }}>
          {attempts.length === 0 ? (
            <div className="empty">
              <div className="empty-icon">
                <FileQuestion size={18} />
              </div>
              <b>No submissions yet</b>
              <p>Publish the assignment and student attempts will appear here.</p>
            </div>
          ) : (
            <div className="list">
              {attempts.map((attempt) => {
                const student = data.students.find((entry) => entry.id === attempt.studentId);
                return (
                  <div key={attempt.id} className="list-item">
                    <Avatar name={student?.name ?? 'Student'} size="sm" />
                    <div className="grow">
                      <b>{student?.name ?? 'Student'}</b>
                      <span>
                        {formatShortDate(attempt.submittedAt)} · attempt {attempt.attempt}
                      </span>
                    </div>
                    <span className={`badge ${attempt.passed ? 'success' : 'warning'}`}>{attempt.score}%</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onView(attempt)}>
                      <Eye size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StudentAssignment({
  assignment,
  attempts,
}: {
  assignment: Assignment;
  attempts: Submission[];
}) {
  const data = useAppData();
  const cloud = useCloud();
  const toast = useToast();
  const [code, setCode] = useState(() => {
    const latest = attempts[0];
    return latest?.code ?? assignment.starterCode;
  });
  const [graded, setGraded] = useState<GradeResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    try {
      const stored = window.localStorage.getItem(`lowe-codelab:assignment:${assignment.id}`);
      if (stored) setCode(stored);
    } catch {
      // ignore storage errors
    }
  }, [assignment.id]);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        window.localStorage.setItem(`lowe-codelab:assignment:${assignment.id}`, code);
      } catch {
        // ignore
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [assignment.id, code]);

  const best = bestSubmission(data, assignment.id, data.currentStudentId);
  const latest = attempts[0];

  const runTests = () => {
    setSubmitted(false);
    setParseError(null);
    const parsed = parse(code, assignment.language);
    const errors = parsed.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
    if (errors.length > 0) {
      setParseError(`Line ${errors[0].line}: ${errors[0].message}`);
      setGraded(null);
      return;
    }
    const result = gradeProgram(parsed.program, assignment.tests);
    setGraded(result);
    toast({
      title: result.passed ? 'All tests passed' : `${result.score}% — not yet`,
      message: result.passed ? 'Submit when you are ready.' : 'Read the failing test, then adjust.',
      tone: result.passed ? 'success' : 'error',
    });
  };

  const submit = async () => {
    setParseError(null);
    const parsed = parse(code, assignment.language);
    const errors = parsed.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
    if (errors.length > 0) {
      setParseError(`Line ${errors[0].line}: ${errors[0].message}`);
      return;
    }
    let result = gradeProgram(parsed.program, assignment.tests);
    if (cloud.status === 'connected' && cloud.session) {
      try {
        result = await gradeAssignmentOnServer(cloud.session, assignment.id, code);
      } catch {
        toast({
          title: 'Server grading unavailable',
          message: 'Graded in this browser instead.',
          tone: 'info',
        });
      }
    }
    setGraded(result);
    actions.submitAssignment({
      assignmentId: assignment.id,
      code,
      outcomes: result.outcomes,
      score: result.score,
      passed: result.passed,
    });
    setSubmitted(true);
    toast({
      title: result.passed ? 'Submitted — passed!' : 'Submitted',
      message: result.passed
        ? `You earned ${assignment.xp} XP.`
        : `Score ${result.score}%. You can try again — every attempt is kept.`,
      tone: result.passed ? 'success' : 'info',
    });
  };

  if (!assignment.published) {
    return (
      <div className="panel">
        <div className="empty">
          <div className="empty-icon">
            <Clock size={20} />
          </div>
          <b>This assignment is not published yet</b>
          <p>Switch to Teacher view to preview or publish it.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="assign-work">
      <div className="stack" style={{ gap: 12 }}>
        {best?.passed ? (
          <div className="submission-banner pass">
            <CheckCircle2 size={20} color="var(--success)" />
            <div className="grow">
              <b>Passed with {best.score}%</b>
              <div className="tiny">
                Best submission on {formatDate(best.submittedAt)} · {attempts.length} attempt
                {attempts.length === 1 ? '' : 's'}
              </div>
            </div>
          </div>
        ) : submitted && graded ? (
          <div className={`submission-banner ${graded.passed ? 'pass' : 'fail'}`}>
            {graded.passed ? <CheckCircle2 size={20} color="var(--success)" /> : <Info size={20} color="var(--warning)" />}
            <div className="grow">
              <b>{graded.passed ? 'Passed' : `Score ${graded.score}%`}</b>
              <div className="tiny">
                {graded.outcomes.filter((outcome) => outcome.passed).length}/{graded.outcomes.length} tests
                passing.
              </div>
            </div>
          </div>
        ) : null}

        <div className="workbench">
          <div className="workbench-head">
            <span className="badge brand">{assignment.language}</span>
            <span className="tiny">
              {attempts.length} previous attempt{attempts.length === 1 ? '' : 's'}
            </span>
            <div className="spacer" />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setCode(assignment.starterCode);
                setGraded(null);
                setSubmitted(false);
              }}
            >
              <RotateCcw size={13} /> Reset
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => navigate('lab')}
            >
              <Code2 size={13} /> Open lab
            </button>
          </div>
          <div className="lab-editor-wrap">
            <CodeEditor value={code} onChange={setCode} language={assignment.language} minHeight={320} ariaLabel="Assignment solution" />
          </div>
          <div className="lab-actions">
            <button type="button" className="btn" data-testid="run-assignment-tests" onClick={runTests}>
              <Play size={15} /> Run tests
            </button>
            <button type="button" className="btn btn-primary" data-testid="submit-assignment" onClick={submit}>
              <Send size={15} /> Submit
            </button>
            {graded ? (
              <span className={`badge ${graded.passed ? 'success' : 'warning'}`}>{graded.score}%</span>
            ) : null}
          </div>
        </div>

        {parseError ? (
          <div className="notice" style={{ color: 'var(--danger)' }}>
            <XCircle size={15} /> {parseError}
          </div>
        ) : null}

        {attempts.length > 0 ? (
          <div className="panel">
            <div className="panel-head">
              <div className="panel-title">
                <Clock size={16} /> Your attempts
              </div>
            </div>
            <div style={{ padding: '4px 16px 10px' }}>
              {attempts.slice(0, 5).map((attempt) => (
                <div key={attempt.id} className="list-item">
                  <span className={`activity-icon ${attempt.passed ? 'success' : ''}`}>
                    {attempt.passed ? <CheckCircle2 size={14} /> : <FileQuestion size={14} />}
                  </span>
                  <div className="grow">
                    <b>Attempt {attempt.attempt}</b>
                    <span>{formatDate(attempt.submittedAt)}</span>
                  </div>
                  <span className={`badge ${attempt.passed ? 'success' : 'warning'}`}>{attempt.score}%</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setCode(attempt.code);
                      setGraded(null);
                      toast({ title: 'Attempt loaded into the editor', tone: 'info' });
                    }}
                  >
                    Load
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="stack" style={{ gap: 12 }}>
        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">
                <FileQuestion size={16} /> Tests
              </div>
              <div className="panel-sub">Visible cases are shown; hidden cases only report pass or fail.</div>
            </div>
          </div>
          <div className="panel-body">
            <div className="test-list">
              {assignment.tests.map((test) => {
                const outcome = graded?.outcomes.find((entry) => entry.testId === test.id);
                const state = outcome ? (outcome.passed ? 'pass' : 'fail') : 'pending';
                return (
                  <div key={test.id} className={`test-case ${state}`}>
                    {state === 'pass' ? (
                      <CheckCircle2 size={14} />
                    ) : state === 'fail' ? (
                      <XCircle size={14} />
                    ) : (
                      <FileQuestion size={14} />
                    )}
                    <div>
                      <b>{test.hidden ? 'Hidden test' : test.name}</b>
                      {test.hidden ? (
                        <span>{outcome ? (outcome.passed ? 'passed' : 'failed') : 'hidden'}</span>
                      ) : (
                        <span>
                          input {test.inputs.length ? test.inputs.join(', ') : 'none'} →{' '}
                          {test.expectedOutput.join(' / ') || '(no output)'}
                        </span>
                      )}
                      {outcome && !outcome.passed && !test.hidden ? (
                        <span>
                          got {outcome.actual.join(' / ') || '(no output)'}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="notice">
          <Info size={15} />
          <span>
            Submissions are graded by the same interpreter that runs the visualizer. Every attempt is saved on
            this device.
          </span>
        </div>

        {latest && !latest.passed ? (
          <div className="notice">
            <ArrowRight size={15} />
            <span>Last attempt scored {latest.score}%. Compare its failing case and try again.</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}



