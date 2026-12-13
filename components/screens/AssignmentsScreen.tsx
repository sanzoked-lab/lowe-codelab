'use client';

import { useMemo, useState } from 'react';
import {
  Award,
  CalendarDays,
  CheckCircle2,
  FilePlus2,
  FileQuestion,
  Search,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import { actions, useAppData } from '@/lib/data/store';
import { assignmentStats, bestSubmission, studentStats } from '@/lib/data/selectors';
import { blankAssignment } from '@/lib/data/seed';
import { navigate } from '@/lib/router';
import { formatShortDate } from '@/lib/utils';
import { AssignmentBuilder } from '@/components/AssignmentBuilder';
import type { Assignment } from '@/lib/data/types';

type Filter = 'all' | 'open' | 'passed' | 'published' | 'drafts';

export function AssignmentsScreen() {
  const data = useAppData();
  const toast = useToastSafe();
  const isTeacher = data.role === 'teacher';
  const [filter, setFilter] = useState<Filter>(isTeacher ? 'published' : 'all');
  const [query, setQuery] = useState('');
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editing, setEditing] = useState<Assignment | null>(null);

  const stats = studentStats(data, data.currentStudentId);
  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return data.assignments
      .filter((assignment) => (isTeacher ? true : assignment.published))
      .filter((assignment) => {
        if (filter === 'published') return assignment.published;
        if (filter === 'drafts') return !assignment.published;
        if (filter === 'passed') return bestSubmission(data, assignment.id, data.currentStudentId)?.passed === true;
        if (filter === 'open') {
          return (
            assignment.published &&
            bestSubmission(data, assignment.id, data.currentStudentId)?.passed !== true
          );
        }
        return true;
      })
      .filter((assignment) => {
        if (!term) return true;
        return (
          assignment.title.toLowerCase().includes(term) ||
          assignment.brief.toLowerCase().includes(term) ||
          assignment.language.toLowerCase().includes(term)
        );
      });
  }, [data, filter, isTeacher, query]);

  const create = () => {
    setEditing(blankAssignment(data.teacher.id));
    setBuilderOpen(true);
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="lab-head">
        <div>
          <div className="eyebrow">{isTeacher ? 'AUTO-GRADED WORK' : 'PRACTICE & SUBMIT'}</div>
          <h1>{isTeacher ? 'Assignments' : 'Your assignments'}</h1>
          <p>
            {isTeacher
              ? 'Write a brief, add test cases and let CodeLab grade every submission instantly.'
              : `${stats.assignmentsPassed} of ${stats.assignmentsAssigned} passed · ${stats.xp.toLocaleString()} XP earned`}
          </p>
        </div>
        {isTeacher ? (
          <button type="button" className="btn btn-primary" onClick={create}>
            <FilePlus2 size={16} /> New assignment
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => navigate('lessons')}>
            <Sparkles size={16} /> Review lessons
          </button>
        )}
      </div>

      <div className="stat-grid" style={{ marginTop: 0 }}>
        {isTeacher ? (
          <>
            <div className="stat">
              <div className="stat-label">Published</div>
              <div className="stat-value">
                {data.assignments.filter((assignment) => assignment.published).length}
              </div>
              <div className="stat-foot">of {data.assignments.length} assignments</div>
            </div>
            <div className="stat">
              <div className="stat-label">Submissions</div>
              <div className="stat-value">{data.submissions.length}</div>
              <div className="stat-foot">
                <Users size={12} /> Across {data.students.length} students
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Average score</div>
              <div className="stat-value">
                {data.submissions.length
                  ? Math.round(
                      data.submissions.reduce((sum, submission) => sum + submission.score, 0) /
                        data.submissions.length,
                    )
                  : 0}
                <small>%</small>
              </div>
              <div className="stat-foot">
                <Target size={12} /> Passing submissions only count once
              </div>
            </div>
            <div className="stat accent">
              <div className="stat-label">Pass rate</div>
              <div className="stat-value">
                {data.submissions.length
                  ? Math.round(
                      (data.submissions.filter((submission) => submission.passed).length /
                        data.submissions.length) *
                        100,
                    )
                  : 0}
                <small>%</small>
              </div>
              <div className="stat-foot">
                <CheckCircle2 size={12} /> Last attempt per student
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="stat">
              <div className="stat-label">Open</div>
              <div className="stat-value">
                {data.assignments.filter(
                  (assignment) =>
                    assignment.published &&
                    bestSubmission(data, assignment.id, data.currentStudentId)?.passed !== true,
                ).length}
              </div>
              <div className="stat-foot">Published and not yet passed</div>
            </div>
            <div className="stat">
              <div className="stat-label">Passed</div>
              <div className="stat-value">{stats.assignmentsPassed}</div>
              <div className="stat-foot">
                <Award size={12} /> Out of {stats.assignmentsAssigned}
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Best score</div>
              <div className="stat-value">
                {Math.max(0, ...data.submissions.filter((s) => s.studentId === data.currentStudentId).map((s) => s.score))}
                <small>%</small>
              </div>
              <div className="stat-foot">Across all submissions</div>
            </div>
            <div className="stat accent">
              <div className="stat-label">XP available</div>
              <div className="stat-value">
                {data.assignments
                  .filter(
                    (assignment) =>
                      assignment.published &&
                      bestSubmission(data, assignment.id, data.currentStudentId)?.passed !== true,
                  )
                  .reduce((sum, assignment) => sum + assignment.xp, 0)}
              </div>
              <div className="stat-foot">
                <ZapInline /> Passing earns the reward
              </div>
            </div>
          </>
        )}
      </div>

      <div className="panel">
        <div className="panel-head" style={{ alignItems: 'center' }}>
          <div className="tabs">
            {isTeacher ? (
              <>
                <button type="button" className={filter === 'published' ? 'on' : ''} onClick={() => setFilter('published')}>
                  Published
                </button>
                <button type="button" className={filter === 'drafts' ? 'on' : ''} onClick={() => setFilter('drafts')}>
                  Drafts
                </button>
                <button type="button" className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
                  All
                </button>
              </>
            ) : (
              <>
                <button type="button" className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
                  All
                </button>
                <button type="button" className={filter === 'open' ? 'on' : ''} onClick={() => setFilter('open')}>
                  Open
                </button>
                <button type="button" className={filter === 'passed' ? 'on' : ''} onClick={() => setFilter('passed')}>
                  Passed
                </button>
              </>
            )}
          </div>
          <div className="row" style={{ marginLeft: 'auto' }}>
            <div className="search-trigger" style={{ display: 'flex', minWidth: 200 }}>
              <Search size={15} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search assignments…"
                aria-label="Search assignments"
                style={{
                  border: 0,
                  outline: 0,
                  background: 'transparent',
                  width: '100%',
                  fontSize: 13,
                  color: 'var(--text)',
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="panel">
          <div className="empty">
            <div className="empty-icon">
              <FileQuestion size={22} />
            </div>
            <b>Nothing here yet</b>
            <p>
              {isTeacher
                ? 'Create an assignment with at least one test case.'
                : 'You have completed every assignment in this filter.'}
            </p>
            {isTeacher ? (
              <button type="button" className="btn btn-primary" onClick={create}>
                <FilePlus2 size={15} /> New assignment
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="assign-grid stagger">
          {visible.map((assignment) => {
            const best = bestSubmission(data, assignment.id, data.currentStudentId);
            const statsForAssignment = assignmentStats(data, assignment.id);
            return (
              <button
                key={assignment.id}
                type="button"
                className="assign-card"
                onClick={() => navigate('assignment', assignment.id)}
              >
                <div className="assign-card-top">
                  <div className="quick-icon violet">
                    <FileQuestion size={16} />
                  </div>
                  <div className="grow">
                    <h3>{assignment.title}</h3>
                    <div className="row" style={{ gap: 5, marginTop: 3 }}>
                      <span className="badge">{assignment.language}</span>
                      {!assignment.published ? <span className="badge warning">Draft</span> : null}
                      {best?.passed ? <span className="badge success">Passed</span> : null}
                    </div>
                  </div>
                </div>
                <p>{assignment.brief}</p>
                <div className="assign-meta">
                  <span className="row" style={{ gap: 4 }}>
                    <CalendarDays size={12} /> {assignment.dueAt ? formatShortDate(assignment.dueAt) : 'No due date'}
                  </span>
                  <span className="row" style={{ gap: 4 }}>
                    <Award size={12} /> {assignment.xp} XP
                  </span>
                  <span className="row" style={{ gap: 4, marginLeft: 'auto' }}>
                    {isTeacher ? (
                      <>
                        <Users size={12} /> {statsForAssignment.passed}/{data.students.length} passed
                      </>
                    ) : best ? (
                      `Best ${best.score}%`
                    ) : (
                      'Not submitted'
                    )}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <AssignmentBuilder
        open={builderOpen}
        assignment={editing}
        onClose={() => {
          setBuilderOpen(false);
          setEditing(null);
        }}
      />
    </div>
  );
}

function ZapInline() {
  return <Sparkles size={12} />;
}

function useToastSafe() {
  // The assignment list does not raise toasts today; keep a stable no-op so the
  // component does not depend on the toast context.
  return (_input: unknown) => undefined;
}
