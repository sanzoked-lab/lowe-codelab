'use client';

import { ArrowRight, CheckCircle2, Clock, Layers } from 'lucide-react';
import type { Lesson, LessonProgress } from '@/lib/data/types';
import { formatDuration } from '@/lib/utils';

interface LessonCardProps {
  lesson: Lesson;
  progress?: LessonProgress;
  onClick: () => void;
  showStatus?: boolean;
}

const LEVEL_LABEL: Record<Lesson['level'], string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

export function LessonCard({ lesson, progress, onClick, showStatus = true }: LessonCardProps) {
  const completed = progress?.status === 'completed';
  const started = progress?.status === 'in_progress' || (progress?.percent ?? 0) > 0;
  const percent = progress?.percent ?? 0;

  return (
    <button type="button" className="lesson-card" onClick={onClick}>
      <div className={`lesson-cover${completed ? ' done' : ''}`}>
        <span className="emoji" aria-hidden="true">
          {lesson.emoji}
        </span>
        <span className={`badge cover-badge ${lesson.level === 'beginner' ? 'brand' : lesson.level === 'intermediate' ? 'violet' : 'cyan'}`}>
          {LEVEL_LABEL[lesson.level]}
        </span>
      </div>
      <div className="lesson-card-body">
        <div className="row" style={{ gap: 6 }}>
          <span className="tiny">{lesson.subject}</span>
          {!lesson.published ? <span className="badge warning">Draft</span> : null}
        </div>
        <span className="lesson-card-title">{lesson.title}</span>
        <span className="lesson-card-desc">{lesson.description}</span>
        <div className="lesson-card-meta">
          <span className="tiny row" style={{ gap: 4 }}>
            <Layers size={12} /> {lesson.blocks.length} blocks
          </span>
          <span className="tiny row" style={{ gap: 4 }}>
            <Clock size={12} /> {formatDuration(lesson.estimatedMinutes)}
          </span>
        </div>
        <div className="lesson-card-foot">
          {showStatus ? (
            <div className="lesson-progress-mini">
              <div className={`bar${completed ? ' success' : ''}`}>
                <span style={{ width: `${percent}%` }} />
              </div>
              <span className="bar-label">{percent}%</span>
            </div>
          ) : (
            <span className="tiny">{lesson.tags.slice(0, 2).join(' · ')}</span>
          )}
          {showStatus ? (
            <span className={completed ? 'badge success' : 'badge'}>
              {completed ? (
                <>
                  <CheckCircle2 size={12} /> Done
                </>
              ) : (
                <>
                  {started ? 'Resume' : 'Start'} <ArrowRight size={12} />
                </>
              )}
            </span>
          ) : (
            <span className={`badge ${lesson.published ? 'success' : 'warning'}`}>
              {lesson.published ? 'Published' : 'Draft'}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

