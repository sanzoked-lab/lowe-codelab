'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  Copy,
  Eye,
  FileQuestion,
  Info,
  Lightbulb,
  Pencil,
  Play,
  Printer,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  Workflow,
  XCircle,
  Zap,
} from 'lucide-react';
import { actions, useAppData } from '@/lib/data/store';
import { getLessonProgress } from '@/lib/data/selectors';
import { navigate } from '@/lib/router';
import { formatDuration, copyText } from '@/lib/utils';
import type { Lesson, LessonBlock } from '@/lib/data/types';
import type { Language } from '@/lib/lang/ast';
import type { GradeResult } from '@/lib/runtime/types';
import { parse } from '@/lib/lang';
import { gradeProgram } from '@/lib/runtime/grade';
import { buildFlowchart } from '@/lib/flowchart/build';
import { CodeBlock } from '@/components/CodeBlock';
import { CodeEditor } from '@/components/CodeEditor';
import { FlowchartView } from '@/components/FlowchartView';
import { LessonBuilder } from '@/components/LessonBuilder';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';

const LEVEL_BADGE: Record<Lesson['level'], string> = {
  beginner: 'brand',
  intermediate: 'violet',
  advanced: 'cyan',
};

const BLOCK_ICON = {
  text: BookOpen,
  callout: Info,
  code: Code2,
  flowchart: Workflow,
  quiz: FileQuestion,
  challenge: Zap,
} as const;

function openInLab(code: string, language: Language) {
  try {
    sessionStorage.setItem('lowe-codelab:lab-import', JSON.stringify({ code, language }));
  } catch {
    // ignore storage denial
  }
  navigate('lab');
}

function blockLabel(block: LessonBlock): string {
  switch (block.type) {
    case 'text':
      return block.title;
    case 'callout':
      return block.title;
    case 'code':
      return block.title;
    case 'flowchart':
      return block.title;
    case 'quiz':
      return block.question.length > 46 ? `${block.question.slice(0, 46)}…` : block.question;
    case 'challenge':
      return block.title;
  }
}

export function LessonScreen({ lessonId }: { lessonId: string }) {
  const data = useAppData();
  const toast = useToast();
  const lesson = data.lessons.find((entry) => entry.id === lessonId) ?? null;
  const progress = lesson ? getLessonProgress(data, lesson.id) : null;
  const isTeacher = data.role === 'teacher';
  const preview = isTeacher;
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editing, setEditing] = useState<Lesson | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [activeBlock, setActiveBlock] = useState<string | null>(null);

  useEffect(() => {
    if (!lesson) return;
    if (!isTeacher) actions.startLesson(lesson.id);
  }, [lesson?.id, isTeacher]);

  if (!lesson) {
    return (
      <div className="panel">
        <div className="empty">
          <div className="empty-icon">
            <BookOpen size={22} />
          </div>
          <b>Lesson not found</b>
          <p>It may have been deleted, or the link is incomplete.</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('lessons')}>
            Back to lessons
          </button>
        </div>
      </div>
    );
  }

  const completed = new Set(progress?.completedBlockIds ?? []);
  const percent = progress?.percent ?? 0;
  const lessonComplete = progress?.status === 'completed';
  const challengeXp = lesson.blocks.reduce(
    (sum, block) => (block.type === 'challenge' && completed.has(block.id) ? sum + block.xp : sum),
    0,
  );

  const markComplete = (block: LessonBlock) => {
    if (preview) {
      toast({
        title: 'Preview mode',
        message: 'Progress is not recorded while you preview as a teacher.',
        tone: 'info',
      });
      return;
    }
    actions.recordBlockComplete(lesson.id, block.id);
    const currentIndex = lesson.blocks.findIndex((entry) => entry.id === block.id);
    const next = lesson.blocks[currentIndex + 1];
    if (next) {
      setTimeout(() => {
        document.getElementById(`block-${next.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    }
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('lessons')}>
          <ArrowLeft size={15} /> All lessons
        </button>
        {isTeacher ? (
          <div className="row">
            <span className={`badge ${lesson.published ? 'success' : 'warning'}`}>
              {lesson.published ? 'Published' : 'Draft'}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                actions.setLessonPublished(lesson.id, !lesson.published);
                toast({
                  title: lesson.published ? 'Lesson unpublished' : 'Lesson published',
                  message: lesson.published
                    ? 'Students can no longer open it.'
                    : 'It is now visible in the student library.',
                  tone: 'success',
                });
              }}
            >
              <Eye size={14} /> {lesson.published ? 'Unpublish' : 'Publish'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setEditing(structuredClone(lesson));
                setBuilderOpen(true);
              }}
            >
              <Pencil size={14} /> Edit
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                actions.duplicateLesson(lesson.id);
                toast({ title: 'Lesson duplicated', message: 'The copy is a draft.', tone: 'success' });
              }}
            >
              <Copy size={14} /> Duplicate
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => window.print()}
              title="Print or save this lesson as a PDF"
            >
              <Printer size={14} /> Print
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteOpen(true)}>
              <Trash2 size={14} />
            </button>
          </div>
        ) : (
          <div className="row">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => window.print()}
              title="Print or save this lesson as a PDF"
            >
              <Printer size={14} /> Print
            </button>
            <span className="badge success">
              <Zap size={12} /> {progress?.percent ?? 0}% complete
            </span>
          </div>
        )}
      </div>

      <header className="lesson-hero">
        <div className="lesson-hero-emoji">{lesson.emoji}</div>
        <div className="lesson-hero-copy">
          <div className="row" style={{ gap: 7 }}>
            <span className={`badge ${LEVEL_BADGE[lesson.level]}`}>{lesson.level}</span>
            <span className="badge">{lesson.subject}</span>
            {preview ? <span className="badge violet">Teacher preview</span> : null}
          </div>
          <h1>{lesson.title}</h1>
          <p>{lesson.description}</p>
          <div className="lesson-hero-meta">
            <span className="chip">
              <BookOpen size={12} /> {lesson.blocks.length} blocks
            </span>
            <span className="chip">
              <Zap size={12} /> {formatDuration(lesson.estimatedMinutes)}
            </span>
            <span className="chip">
              <Trophy size={12} /> {challengeXp + (lessonComplete ? 120 : 0)} XP available
            </span>
          </div>
        </div>
        {!preview ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            <div className="ring" style={{ width: 86, height: 86 }}>
              <svg width="86" height="86" viewBox="0 0 86 86" aria-hidden="true">
                <defs>
                  <linearGradient id="ringGradient" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#e8625b" />
                    <stop offset="0.6" stopColor="#d93649" />
                    <stop offset="1" stopColor="#efbd89" />
                  </linearGradient>
                </defs>
                <circle className="ring-track" cx="43" cy="43" r="35" fill="none" strokeWidth="7" />
                <circle
                  className="ring-fill"
                  cx="43"
                  cy="43"
                  r="35"
                  fill="none"
                  strokeWidth="7"
                  strokeDasharray={2 * Math.PI * 35}
                  strokeDashoffset={2 * Math.PI * 35 * (1 - percent / 100)}
                />
              </svg>
              <div className="ring-label">
                <b>{percent}%</b>
              </div>
            </div>
          </div>
        ) : null}
      </header>

      <div className="lesson-layout">
        <div className="lesson-content">
          {lesson.blocks.map((block, index) => {
            const Icon = BLOCK_ICON[block.type];
            const isDone = !preview && completed.has(block.id);
            return (
              <section className="block" id={`block-${block.id}`} key={block.id}>
                <div className="block-head">
                  <span className="block-type">
                    <Icon size={13} /> {block.type}
                  </span>
                  {block.type === 'text' || block.type === 'callout' || block.type === 'code' || block.type === 'flowchart' ? (
                    <h2>{block.title}</h2>
                  ) : block.type === 'challenge' ? (
                    <h2>{block.title}</h2>
                  ) : (
                    <h2>Quick check</h2>
                  )}
                  {isDone ? (
                    <span className="badge success">
                      <CheckCircle2 size={12} /> Done
                    </span>
                  ) : (
                    <span className="tiny">
                      {index + 1} / {lesson.blocks.length}
                    </span>
                  )}
                </div>
                <div className="block-body">
                  {block.type === 'text' ? (
                    <div className="prose">{block.body}</div>
                  ) : block.type === 'callout' ? (
                    <div className={`callout ${block.tone}`}>
                      <div className="callout-icon">
                        <Info size={15} />
                      </div>
                      <div>
                        <b>{block.title}</b>
                        <p>{block.body}</p>
                      </div>
                    </div>
                  ) : block.type === 'code' ? (
                    <div className="stack" style={{ gap: 10 }}>
                      <CodeBlock
                        code={block.code}
                        language={block.language}
                        title={`${block.title.toLowerCase().replace(/\s+/g, '-')}.${block.language === 'pseudocode' ? 'pseudo' : block.language}`}
                        actions={
                          <>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ height: 26, background: 'rgba(255,255,255,0.06)', color: '#cbd5e1', borderColor: 'transparent' }}
                              onClick={async () => {
                                const ok = await copyText(block.code);
                                toast({ title: ok ? 'Code copied' : 'Copy failed', tone: ok ? 'success' : 'error' });
                              }}
                            >
                              <Copy size={12} /> Copy
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ height: 26, background: 'rgba(255,255,255,0.06)', color: '#cbd5e1', borderColor: 'transparent' }}
                              onClick={() => openInLab(block.code, block.language)}
                            >
                              <Play size={12} /> Run
                            </button>
                          </>
                        }
                      />
                      {block.caption ? <p className="tiny">{block.caption}</p> : null}
                    </div>
                  ) : block.type === 'flowchart' ? (
                    <FlowchartBlock code={block.code} caption={block.caption} />
                  ) : block.type === 'quiz' ? (
                    <QuizBlock lesson={lesson} block={block} preview={preview} />
                  ) : (
                    <ChallengeBlock lesson={lesson} block={block} preview={preview} />
                  )}

                  {(block.type === 'text' ||
                    block.type === 'callout' ||
                    block.type === 'code' ||
                    block.type === 'flowchart') && (
                    <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => markComplete(block)}
                        disabled={isDone}
                      >
                        {isDone ? (
                          <>
                            <CheckCircle2 size={14} /> Completed
                          </>
                        ) : (
                          <>
                            Mark complete <ArrowRight size={14} />
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </section>
            );
          })}

          {lessonComplete && !preview ? (
            <div className="lesson-complete">
              <div className="big">
                <Trophy size={24} />
              </div>
              <h2>Lesson complete</h2>
              <p className="tiny">
                You finished all {lesson.blocks.length} blocks of “{lesson.title}”. Nice work.
              </p>
              <div className="row" style={{ marginTop: 4 }}>
                <button type="button" className="btn btn-primary" onClick={() => navigate('lessons')}>
                  Choose another lesson
                </button>
                <button type="button" className="btn" onClick={() => navigate('lab')}>
                  Practise in the Code Lab
                </button>
              </div>
            </div>
          ) : null}

          {preview ? (
            <div className="notice">
              <Eye size={15} />
              <span>
                You are previewing this lesson. Quiz answers and coding challenges work, but nothing is
                recorded against a student.
              </span>
            </div>
          ) : null}
        </div>

        <aside className="lesson-outline">
          {preview ? (
            <div className="panel">
              <div className="panel-head">
                <div>
                  <div className="panel-title">
                    <Eye size={16} /> Preview mode
                  </div>
                  <div className="panel-sub">Student progress is hidden</div>
                </div>
              </div>
              <div className="panel-body">
                <p className="tiny">
                  Open the Classroom to review learner progress. Previews never change a student&apos;s record.
                </p>
              </div>
            </div>
          ) : (
            <div className="panel">
              <div className="panel-head">
                <div>
                  <div className="panel-title">
                    <Zap size={16} /> Lesson progress
                  </div>
                  <div className="panel-sub">
                    {completed.size} of {lesson.blocks.length} blocks
                  </div>
                </div>
              </div>
              <div className="panel-body">
                <div className="bar lg">
                  <span style={{ width: `${percent}%` }} />
                </div>
                <div className="row" style={{ marginTop: 8, justifyContent: 'space-between' }}>
                  <span className="tiny">{percent}% complete</span>
                  <span className="badge">+{challengeXp + (lessonComplete ? 120 : 0)} XP</span>
                </div>
                {lesson.objectives.length > 0 ? (
                  <div style={{ marginTop: 14 }}>
                    <div className="field-label" style={{ marginBottom: 5 }}>
                      You will be able to
                    </div>
                    <ul style={{ paddingLeft: 16, margin: 0, display: 'grid', gap: 4 }}>
                      {lesson.objectives.map((objective) => (
                        <li key={objective} className="tiny" style={{ color: 'var(--text-soft)' }}>
                          {objective}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </div>
          )}

          <div className="panel">
            <div className="panel-head">
              <div className="panel-title">
                <BookOpen size={16} /> Outline
              </div>
            </div>
            <div className="panel-body">
              <div className="outline-list">
                {lesson.blocks.map((block, index) => {
                  const Icon = BLOCK_ICON[block.type];
                  const done = !preview && completed.has(block.id);
                  return (
                    <button
                      key={block.id}
                      type="button"
                      className={`outline-item${done ? ' done' : ''}${activeBlock === block.id ? ' active' : ''}`}
                      onClick={() => {
                        setActiveBlock(block.id);
                        document.getElementById(`block-${block.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                    >
                      <span className="idx">{done ? '✓' : index + 1}</span>
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {blockLabel(block)}
                      </span>
                      <Icon size={12} style={{ opacity: 0.55 }} />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {isTeacher ? (
            <div className="notice">
              <Sparkles size={15} />
              <span>Edit this lesson to add blocks, tweak quizzes or change the challenge tests.</span>
            </div>
          ) : null}
        </aside>
      </div>

      <LessonBuilder
        open={builderOpen}
        lesson={editing}
        onClose={() => {
          setBuilderOpen(false);
          setEditing(null);
        }}
      />

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete this lesson?"
        subtitle="This cannot be undone. Student progress for this lesson will be removed too."
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setDeleteOpen(false)}>
              Keep lesson
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                actions.deleteLesson(lesson.id);
                setDeleteOpen(false);
                toast({ title: 'Lesson deleted', tone: 'success' });
                navigate('lessons');
              }}
            >
              <Trash2 size={15} /> Delete lesson
            </button>
          </>
        }
      >
        <p className="tiny">
          “{lesson.title}” has {lesson.blocks.length} blocks. Assignments linked to it stay available.
        </p>
      </Modal>
    </div>
  );
}

function FlowchartBlock({ code, caption }: { code: string; caption: string }) {
  const parsed = useMemo(() => parse(code, 'pseudocode'), [code]);
  const chart = useMemo(() => buildFlowchart(parsed.program), [parsed.program]);
  const errors = parsed.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');

  return (
    <div className="stack" style={{ gap: 8 }}>
      {errors.length > 0 ? (
        <div className="notice">
          <Info size={15} /> {errors[0].message} (line {errors[0].line})
        </div>
      ) : null}
      <FlowchartView chart={chart} />
      {caption ? <p className="tiny">{caption}</p> : null}
    </div>
  );
}

function QuizBlock({
  lesson,
  block,
  preview,
}: {
  lesson: Lesson;
  block: Extract<LessonBlock, { type: 'quiz' }>;
  preview: boolean;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const answered = selected !== null;
  const correct = selected === block.answerIndex;

  return (
    <div>
      <div className="prose" style={{ fontSize: 15 }}>
        {block.question}
      </div>
      <div className="quiz-options">
        {block.options.map((option, index) => {
          const state = answered
            ? index === block.answerIndex
              ? 'correct'
              : index === selected
                ? 'wrong'
                : ''
            : '';
          return (
            <button
              key={index}
              type="button"
              className={`quiz-option ${state}`}
              disabled={answered}
              onClick={() => {
                setSelected(index);
                if (!preview) actions.recordQuiz(lesson.id, block.id, index, index === block.answerIndex);
              }}
            >
              <span className="letter">{String.fromCharCode(65 + index)}</span>
              <span style={{ flex: 1 }}>{option}</span>
              {answered && index === block.answerIndex ? <CheckCircle2 size={16} color="var(--success)" /> : null}
              {answered && index === selected && !correct ? <XCircle size={16} color="var(--danger)" /> : null}
            </button>
          );
        })}
      </div>
      {answered ? (
        <>
          <div className={`quiz-explain${correct ? '' : ' bad'}`}>
            {correct ? <CheckCircle2 size={15} /> : <Info size={15} />}
            <span>
              {correct ? 'Correct. ' : 'Not quite. '}
              {block.explanation}
            </span>
          </div>
          {!correct ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              style={{ marginTop: 8 }}
              onClick={() => setSelected(null)}
            >
              <RotateCcw size={13} /> Try again
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function ChallengeBlock({
  lesson,
  block,
  preview,
}: {
  lesson: Lesson;
  block: Extract<LessonBlock, { type: 'challenge' }>;
  preview: boolean;
}) {
  const toast = useToast();
  const [code, setCode] = useState(block.starterCode);
  const [result, setResult] = useState<GradeResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [hintsShown, setHintsShown] = useState(0);
  const [running, setRunning] = useState(false);

  const run = () => {
    setRunning(true);
    setParseError(null);
    const parsed = parse(code, block.language);
    const errors = parsed.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
    if (errors.length > 0) {
      setParseError(`${errors[0].message} (line ${errors[0].line})`);
      setResult(null);
      setRunning(false);
      return;
    }
    const graded = gradeProgram(parsed.program, block.tests);
    setResult(graded);
    setRunning(false);
    if (graded.passed) {
      toast({
        title: 'All tests passed',
        message: preview ? 'Preview only — progress not saved.' : `+${block.xp} XP earned.`,
        tone: 'success',
      });
      if (!preview) actions.recordBlockComplete(lesson.id, block.id);
    } else {
      toast({
        title: `${graded.score}% — keep going`,
        message: 'Check the failing test on the right.',
        tone: 'error',
      });
    }
  };

  const outcomeFor = (id: string) => result?.outcomes.find((outcome) => outcome.testId === id);

  return (
    <div className="challenge-grid">
      <div className="stack" style={{ gap: 10 }}>
        <p className="prose" style={{ fontSize: 13.5 }}>
          {block.brief}
        </p>
        <CodeEditor value={code} onChange={setCode} language={block.language} minHeight={260} ariaLabel="Challenge solution" />
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={run} disabled={running}>
            <Play size={15} /> {running ? 'Running…' : 'Run tests'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCode(block.starterCode)}>
            <RotateCcw size={13} /> Reset
          </button>
          {block.hints.length > 0 ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setHintsShown((count) => Math.min(block.hints.length, count + 1))}
              disabled={hintsShown >= block.hints.length}
            >
              <Lightbulb size={13} /> Hint {hintsShown > 0 ? `${hintsShown}/${block.hints.length}` : ''}
            </button>
          ) : null}
          {result?.passed ? (
            <span className="badge success">
              <CheckCircle2 size={12} /> Passed
            </span>
          ) : null}
        </div>
        {parseError ? (
          <div className="notice" style={{ color: 'var(--danger)' }}>
            <XCircle size={15} /> {parseError}
          </div>
        ) : null}
        {hintsShown > 0 ? (
          <div className="callout tip">
            <div className="callout-icon">
              <Lightbulb size={15} />
            </div>
            <div>
              <b>Hint {hintsShown}</b>
              <p>{block.hints[hintsShown - 1]}</p>
            </div>
          </div>
        ) : null}
      </div>

      <div className="stack" style={{ gap: 8 }}>
        <div className="field-label">Tests</div>
        <div className="test-list">
          {block.tests.map((test) => {
            const outcome = outcomeFor(test.id);
            const status = !outcome ? 'pending' : outcome.passed ? 'pass' : 'fail';
            return (
              <div key={test.id} className={`test-case ${status}`}>
                {status === 'pass' ? (
                  <CheckCircle2 size={14} />
                ) : status === 'fail' ? (
                  <XCircle size={14} />
                ) : (
                  <FileQuestion size={14} />
                )}
                <div>
                  <b>{test.hidden ? 'Hidden test' : test.name}</b>
                  {outcome && !outcome.passed && !test.hidden ? (
                    <span>
                      expected {JSON.stringify(outcome.expected)} · got {JSON.stringify(outcome.actual)}
                    </span>
                  ) : test.hidden ? (
                    <span>{outcome ? (outcome.passed ? 'passed' : 'failed') : 'not run yet'}</span>
                  ) : (
                    <span>
                      input {test.inputs.length ? test.inputs.join(', ') : 'none'} →{' '}
                      {test.expectedOutput.join(' / ') || '(no output)'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {result ? (
          <div className={`notice`}>
            {result.passed ? <CheckCircle2 size={15} /> : <Info size={15} />}
            <span>
              Score {result.score}% · {result.outcomes.filter((outcome) => outcome.passed).length}/
              {result.outcomes.length} tests passing.
            </span>
          </div>
        ) : (
          <div className="notice">
            <Info size={15} /> Run the tests to see per-case feedback here.
          </div>
        )}
        <div className="row" style={{ marginTop: 4 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => openInLab(code, block.language)}
          >
            <Code2 size={13} /> Open in Code Lab
          </button>
        </div>
      </div>
    </div>
  );
}


