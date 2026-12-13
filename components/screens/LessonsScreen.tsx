'use client';

import { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, FilePlus2, Filter, Search, Sparkles } from 'lucide-react';
import { actions, currentStudent, useAppData } from '@/lib/data/store';
import { classSummary, getLessonProgress, studentStats } from '@/lib/data/selectors';
import { blankLesson } from '@/lib/data/seed';
import { navigate } from '@/lib/router';
import { LessonCard } from '@/components/LessonCard';
import { LessonBuilder } from '@/components/LessonBuilder';
import type { Lesson, Level } from '@/lib/data/types';

type StatusFilter = 'all' | 'published' | 'drafts';

export function LessonsScreen() {
  const data = useAppData();
  const isTeacher = data.role === 'teacher';
  const student = currentStudent(data);
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<'all' | Level>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editing, setEditing] = useState<Lesson | null>(null);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return data.lessons
      .filter((lesson) => (isTeacher ? true : lesson.published))
      .filter((lesson) => (level === 'all' ? true : lesson.level === level))
      .filter((lesson) => {
        if (!isTeacher || status === 'all') return true;
        return status === 'published' ? lesson.published : !lesson.published;
      })
      .filter((lesson) => {
        if (!term) return true;
        return (
          lesson.title.toLowerCase().includes(term) ||
          lesson.description.toLowerCase().includes(term) ||
          lesson.tags.some((tag) => tag.toLowerCase().includes(term)) ||
          lesson.subject.toLowerCase().includes(term)
        );
      });
  }, [data.lessons, isTeacher, level, query, status]);

  const published = data.lessons.filter((lesson) => lesson.published);
  const stats = studentStats(data, data.currentStudentId);
  const summary = classSummary(data);
  const inProgress = data.progress.filter(
    (entry) => entry.studentId === data.currentStudentId && entry.status === 'in_progress',
  ).length;

  const startNew = () => {
    const lesson = blankLesson(data.teacher.id);
    setEditing(lesson);
    setBuilderOpen(true);
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="lab-head">
        <div>
          <div className="eyebrow">{isTeacher ? 'TEACHER STUDIO' : 'STUDENT LAB'}</div>
          <h1>{isTeacher ? 'Lesson library' : 'Learn by building'}</h1>
          <p>
            {isTeacher
              ? 'Draft, publish and iterate on interactive lessons. Students see published lessons instantly.'
              : `${stats.completedLessons} of ${stats.totalLessons} lessons complete · ${inProgress} in progress`}
          </p>
        </div>
        {isTeacher ? (
          <button type="button" className="btn btn-primary" onClick={startNew}>
            <FilePlus2 size={16} /> New lesson
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => navigate('lab')}>
            <Sparkles size={16} /> Open Code Lab
          </button>
        )}
      </div>

      <div className="stat-grid" style={{ marginTop: 0 }}>
        {isTeacher ? (
          <>
            <div className="stat">
              <div className="stat-label">Lessons</div>
              <div className="stat-value">{data.lessons.length}</div>
              <div className="stat-foot">
                <BookOpen size={12} /> {published.length} published
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Drafts</div>
              <div className="stat-value">{data.lessons.length - published.length}</div>
              <div className="stat-foot">Hidden from students</div>
            </div>
            <div className="stat">
              <div className="stat-label">Blocks authored</div>
              <div className="stat-value">
                {data.lessons.reduce((sum, lesson) => sum + lesson.blocks.length, 0)}
              </div>
              <div className="stat-foot">Text, code, quizzes, challenges</div>
            </div>
            <div className="stat accent">
              <div className="stat-label">Class completion</div>
              <div className="stat-value">
                {summary.averageCompletion}
                <small>%</small>
              </div>
              <div className="stat-foot">Across the class</div>
            </div>
          </>
        ) : (
          <>
            <div className="stat">
              <div className="stat-label">Available</div>
              <div className="stat-value">{published.length}</div>
              <div className="stat-foot">Published lessons</div>
            </div>
            <div className="stat">
              <div className="stat-label">Completed</div>
              <div className="stat-value">{stats.completedLessons}</div>
              <div className="stat-foot">
                <CheckCircle2 size={12} /> {stats.completionPercent}% of the course
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">In progress</div>
              <div className="stat-value">{inProgress}</div>
              <div className="stat-foot">Pick one up below</div>
            </div>
            <div className="stat accent">
              <div className="stat-label">Quiz average</div>
              <div className="stat-value">
                {stats.averageQuiz}
                <small>%</small>
              </div>
              <div className="stat-foot">Across completed checks</div>
            </div>
          </>
        )}
      </div>

      <div className="panel">
        <div className="panel-head" style={{ alignItems: 'center' }}>
          <div className="tabs">
            <button
              type="button"
              className={level === 'all' ? 'on' : ''}
              onClick={() => setLevel('all')}
            >
              <Filter size={13} /> All levels
            </button>
            <button type="button" className={level === 'beginner' ? 'on' : ''} onClick={() => setLevel('beginner')}>
              Beginner
            </button>
            <button
              type="button"
              className={level === 'intermediate' ? 'on' : ''}
              onClick={() => setLevel('intermediate')}
            >
              Intermediate
            </button>
            <button type="button" className={level === 'advanced' ? 'on' : ''} onClick={() => setLevel('advanced')}>
              Advanced
            </button>
          </div>
          <div className="row" style={{ marginLeft: 'auto' }}>
            {isTeacher ? (
              <select
                className="select"
                value={status}
                onChange={(event) => setStatus(event.target.value as StatusFilter)}
                style={{ width: 130 }}
                aria-label="Filter by status"
              >
                <option value="all">All statuses</option>
                <option value="published">Published</option>
                <option value="drafts">Drafts</option>
              </select>
            ) : null}
            <div className="search-trigger" style={{ display: 'flex', minWidth: 200 }}>
              <Search size={15} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search lessons…"
                aria-label="Search lessons"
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
              <BookOpen size={22} />
            </div>
            <b>No lessons match those filters</b>
            <p>Try clearing the search or choosing a different level.</p>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setQuery('');
                setLevel('all');
                setStatus('all');
              }}
            >
              Reset filters
            </button>
          </div>
        </div>
      ) : (
        <div className="lesson-grid stagger">
          {visible.map((lesson) => (
            <LessonCard
              key={lesson.id}
              lesson={lesson}
              progress={isTeacher ? undefined : getLessonProgress(data, lesson.id)}
              showStatus={!isTeacher}
              onClick={() => navigate('lesson', lesson.id)}
            />
          ))}
        </div>
      )}

      {isTeacher ? (
        <div className="notice">
          <Sparkles size={15} />
          <span>
            Tip: open any lesson to preview it exactly as {student.name.split(' ')[0]} would see it. Use
            “Draft with AI” in the editor to generate a full outline from a title.
          </span>
        </div>
      ) : null}

      <LessonBuilder
        open={builderOpen}
        lesson={editing}
        onClose={() => {
          setBuilderOpen(false);
          setEditing(null);
        }}
      />
    </div>
  );
}
