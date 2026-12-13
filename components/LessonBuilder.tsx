'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Code2,
  FileQuestion,
  Info,
  Layers,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Workflow,
  Zap,
} from 'lucide-react';
import type { Lesson, LessonBlock, Level } from '@/lib/data/types';
import type { Language } from '@/lib/lang/ast';
import { blankBlock } from '@/lib/data/seed';
import { actions, makeId, useAppData } from '@/lib/data/store';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { TestEditor } from '@/components/TestEditor';
import { generateLessonOutline } from '@/lib/ai/lesson';

interface LessonBuilderProps {
  open: boolean;
  lesson: Lesson | null;
  onClose: () => void;
}

const LANGUAGES: Array<{ value: Language; label: string }> = [
  { value: 'pseudocode', label: 'Pseudocode' },
  { value: 'python', label: 'Python' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
];

const LEVELS: Array<{ value: Level; label: string }> = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
];

const BLOCK_LABELS: Record<LessonBlock['type'], string> = {
  text: 'Text',
  callout: 'Callout',
  code: 'Code',
  flowchart: 'Flowchart',
  quiz: 'Quiz',
  challenge: 'Challenge',
};

export function LessonBuilder({ open, lesson, onClose }: LessonBuilderProps) {
  const toast = useToast();
  const data = useAppData();
  const isExisting = lesson ? data.lessons.some((entry) => entry.id === lesson.id) : false;
  const [draft, setDraft] = useState<Lesson | null>(lesson ? structuredClone(lesson) : null);
  const [aiBusy, setAiBusy] = useState(false);

  useEffect(() => {
    if (open && lesson) setDraft(structuredClone(lesson));
  }, [open, lesson]);

  const totalMinutes = useMemo(() => {
    if (!draft) return 0;
    return draft.blocks.reduce((sum, block) => {
      if (block.type === 'challenge') return sum + 8;
      if (block.type === 'quiz') return sum + 3;
      if (block.type === 'code' || block.type === 'flowchart') return sum + 4;
      return sum + 2;
    }, 0);
  }, [draft]);

  if (!draft) return null;

  const update = (patch: Partial<Lesson>) => setDraft((current) => (current ? { ...current, ...patch } : current));

  const updateBlock = (id: string, patch: Partial<LessonBlock>) => {
    setDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        blocks: current.blocks.map((block) =>
          block.id === id ? ({ ...block, ...patch } as LessonBlock) : block,
        ),
      };
    });
  };

  const moveBlock = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.blocks.length) return;
    const blocks = [...draft.blocks];
    const [item] = blocks.splice(index, 1);
    blocks.splice(target, 0, item);
    update({ blocks });
  };

  const addBlock = (type: LessonBlock['type']) => {
    update({ blocks: [...draft.blocks, blankBlock(type)] });
  };

  const save = (publish?: boolean) => {
    if (!draft.title.trim()) {
      toast({ title: 'A lesson needs a title', tone: 'error' });
      return;
    }
    if (draft.blocks.length === 0) {
      toast({ title: 'Add at least one block', message: 'A published lesson needs content.', tone: 'error' });
      return;
    }
    const ungraded = draft.blocks.find(
      (block): block is Extract<LessonBlock, { type: 'challenge' }> =>
        block.type === 'challenge' && block.tests.length === 0,
    );
    if (ungraded) {
      toast({
        title: 'A challenge has no tests',
        message: `Add at least one test to “${ungraded.title}”.`,
        tone: 'error',
      });
      return;
    }
    const next: Lesson = {
      ...draft,
      title: draft.title.trim(),
      description: draft.description.trim(),
      published: publish ?? draft.published,
      objectives: draft.objectives.map((objective) => objective.trim()).filter(Boolean),
      tags: draft.tags.map((tag) => tag.trim()).filter(Boolean),
      updatedAt: new Date().toISOString(),
    };
    actions.saveLesson(next);
    toast({
      title: next.published ? 'Lesson published' : 'Lesson saved as draft',
      message: next.published
        ? 'Students in your class can now open it.'
        : 'It stays private until you publish it.',
      tone: 'success',
    });
    onClose();
  };

  const draftWithAi = async () => {
    const topic = draft.title.trim() && draft.title !== 'Untitled lesson' ? draft.title : 'variables and input';
    setAiBusy(true);
    try {
      const outline = generateLessonOutline(topic, draft.level);
      const blocks: LessonBlock[] = [];
      for (const step of outline.steps) {
        blocks.push({
          id: makeId('block'),
          type: 'text',
          title: step.heading,
          body: step.body,
        });
        if (step.code) {
          blocks.push({
            id: makeId('block'),
            type: 'code',
            title: `${step.heading} — example`,
            language: 'pseudocode',
            code: step.code,
            caption: '',
          });
        }
      }
      for (const item of outline.quiz) {
        blocks.push({
          id: makeId('block'),
          type: 'quiz',
          question: item.question,
          options: item.options,
          answerIndex: item.answerIndex,
          explanation: item.explanation,
        });
      }
      blocks.push({
        id: makeId('block'),
        type: 'callout',
        tone: 'tip',
        title: `Challenge idea: ${outline.challenge.title}`,
        body: outline.challenge.brief,
      });
      update({
        title: outline.title,
        description: outline.summary,
        objectives: outline.objectives,
        tags: outline.concepts,
        blocks,
        estimatedMinutes: Math.max(15, totalMinutes || outline.steps.length * 5),
      });
      toast({ title: 'Outline drafted', message: 'Review and edit each block before publishing.', tone: 'info' });
    } catch (error) {
      toast({
        title: 'Could not draft the outline',
        message: error instanceof Error ? error.message : 'Try again.',
        tone: 'error',
      });
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={isExisting ? 'Edit lesson' : 'Create a lesson'}
      subtitle="Build it from blocks. Everything is editable and autosaved when you press save."
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" onClick={() => save(false)}>
            <Save size={15} /> Save draft
          </button>
          <button type="button" className="btn btn-primary" onClick={() => save(true)}>
            <Zap size={15} /> Save &amp; publish
          </button>
        </>
      }
    >
      <div className="stack" style={{ gap: 16 }}>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div className="field" style={{ width: 86 }}>
            <label className="field-label" htmlFor="lesson-emoji">
              Icon
            </label>
            <input
              id="lesson-emoji"
              className="input"
              value={draft.emoji}
              maxLength={4}
              onChange={(event) => update({ emoji: event.target.value })}
              style={{ textAlign: 'center', fontSize: 20 }}
            />
          </div>
          <div className="field" style={{ flex: 1, minWidth: 220 }}>
            <label className="field-label" htmlFor="lesson-title">
              Lesson title
            </label>
            <input
              id="lesson-title"
              className="input"
              value={draft.title}
              onChange={(event) => update({ title: event.target.value })}
              placeholder="e.g. Loops that count"
            />
          </div>
          <button
            type="button"
            className="btn btn-soft"
            onClick={draftWithAi}
            disabled={aiBusy}
            title="Generate a full outline from the title"
            style={{ alignSelf: 'flex-end' }}
          >
            <Sparkles size={15} /> {aiBusy ? 'Drafting…' : 'Draft with AI'}
          </button>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="lesson-desc">
            Description
          </label>
          <textarea
            id="lesson-desc"
            className="textarea"
            value={draft.description}
            onChange={(event) => update({ description: event.target.value })}
            placeholder="One or two sentences that tell a student what they will be able to do."
          />
        </div>

        <div className="row">
          <div className="field" style={{ flex: 1, minWidth: 120 }}>
            <label className="field-label" htmlFor="lesson-subject">
              Subject
            </label>
            <input
              id="lesson-subject"
              className="input"
              value={draft.subject}
              onChange={(event) => update({ subject: event.target.value })}
            />
          </div>
          <div className="field" style={{ flex: 1, minWidth: 120 }}>
            <label className="field-label" htmlFor="lesson-level">
              Level
            </label>
            <select
              id="lesson-level"
              className="select"
              value={draft.level}
              onChange={(event) => update({ level: event.target.value as Level })}
            >
              {LEVELS.map((level) => (
                <option key={level.value} value={level.value}>
                  {level.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ width: 120 }}>
            <label className="field-label" htmlFor="lesson-minutes">
              Minutes
            </label>
            <input
              id="lesson-minutes"
              type="number"
              min={5}
              max={180}
              className="input"
              value={draft.estimatedMinutes}
              onChange={(event) => update({ estimatedMinutes: Number(event.target.value) || 20 })}
            />
          </div>
        </div>

        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div className="field" style={{ flex: 1, minWidth: 220 }}>
            <label className="field-label" htmlFor="lesson-objectives">
              Objectives (one per line)
            </label>
            <textarea
              id="lesson-objectives"
              className="textarea"
              value={draft.objectives.join('\n')}
              onChange={(event) => update({ objectives: event.target.value.split(/\r?\n/) })}
              placeholder={'Explain what a loop does\nWrite a FOR loop'}
            />
          </div>
          <div className="field" style={{ flex: 1, minWidth: 180 }}>
            <label className="field-label" htmlFor="lesson-tags">
              Tags (comma separated)
            </label>
            <textarea
              id="lesson-tags"
              className="textarea"
              value={draft.tags.join(', ')}
              onChange={(event) => update({ tags: event.target.value.split(',') })}
              placeholder="loops, iteration, algorithms"
            />
          </div>
        </div>

        <div className="divider" />

        <div className="section-head" style={{ margin: 0 }}>
          <div>
            <div className="eyebrow muted">CONTENT</div>
            <h2 style={{ fontSize: 18 }}>{draft.blocks.length} blocks</h2>
            <p>Roughly {totalMinutes} minutes of learner time.</p>
          </div>
          <span className={`badge ${draft.published ? 'success' : 'warning'}`}>
            {draft.published ? 'Published' : 'Draft'}
          </span>
        </div>

        <div className="stack" style={{ gap: 10 }}>
          {draft.blocks.map((block, index) => (
            <div className="block-editor" key={block.id}>
              <div className="block-editor-head">
                <span className="grow">
                  {index + 1}. {BLOCK_LABELS[block.type]}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 28, height: 28 }}
                  onClick={() => moveBlock(index, -1)}
                  disabled={index === 0}
                  aria-label="Move block up"
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 28, height: 28 }}
                  onClick={() => moveBlock(index, 1)}
                  disabled={index === draft.blocks.length - 1}
                  aria-label="Move block down"
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 28, height: 28, color: 'var(--danger)' }}
                  onClick={() => update({ blocks: draft.blocks.filter((entry) => entry.id !== block.id) })}
                  aria-label="Delete block"
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <div className="block-editor-body">
                <BlockFields block={block} onChange={(patch) => updateBlock(block.id, patch)} />
              </div>
            </div>
          ))}
        </div>

        <div>
          <div className="field-label" style={{ marginBottom: 7 }}>
            Add a block
          </div>
          <div className="row">
            <button type="button" className="btn btn-sm" onClick={() => addBlock('text')}>
              <BookOpen size={13} /> Text
            </button>
            <button type="button" className="btn btn-sm" onClick={() => addBlock('callout')}>
              <Info size={13} /> Callout
            </button>
            <button type="button" className="btn btn-sm" onClick={() => addBlock('code')}>
              <Code2 size={13} /> Code
            </button>
            <button type="button" className="btn btn-sm" onClick={() => addBlock('flowchart')}>
              <Workflow size={13} /> Flowchart
            </button>
            <button type="button" className="btn btn-sm" onClick={() => addBlock('quiz')}>
              <FileQuestion size={13} /> Quiz
            </button>
            <button type="button" className="btn btn-sm" onClick={() => addBlock('challenge')}>
              <Zap size={13} /> Challenge
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function BlockFields({
  block,
  onChange,
}: {
  block: LessonBlock;
  onChange: (patch: Partial<LessonBlock>) => void;
}) {
  switch (block.type) {
    case 'text':
      return (
        <>
          <input
            className="input"
            value={block.title}
            onChange={(event) => onChange({ title: event.target.value })}
            placeholder="Section title"
            aria-label="Section title"
          />
          <textarea
            className="textarea"
            value={block.body}
            onChange={(event) => onChange({ body: event.target.value })}
            placeholder="Explain the idea…"
            rows={4}
            aria-label="Section body"
          />
        </>
      );
    case 'callout':
      return (
        <>
          <div className="row">
            <select
              className="select"
              value={block.tone}
              onChange={(event) => onChange({ tone: event.target.value as 'info' | 'tip' | 'warning' | 'success' })}
              style={{ width: 140 }}
              aria-label="Callout tone"
            >
              <option value="info">Info</option>
              <option value="tip">Tip</option>
              <option value="warning">Warning</option>
              <option value="success">Success</option>
            </select>
            <input
              className="input"
              value={block.title}
              onChange={(event) => onChange({ title: event.target.value })}
              placeholder="Callout title"
              aria-label="Callout title"
            />
          </div>
          <textarea
            className="textarea"
            value={block.body}
            onChange={(event) => onChange({ body: event.target.value })}
            rows={3}
            aria-label="Callout body"
          />
        </>
      );
    case 'code':
      return (
        <>
          <div className="row">
            <input
              className="input"
              value={block.title}
              onChange={(event) => onChange({ title: event.target.value })}
              placeholder="Example title"
              aria-label="Example title"
            />
            <select
              className="select"
              value={block.language}
              onChange={(event) => onChange({ language: event.target.value as Language })}
              style={{ width: 140 }}
              aria-label="Code language"
            >
              {LANGUAGES.map((language) => (
                <option key={language.value} value={language.value}>
                  {language.label}
                </option>
              ))}
            </select>
          </div>
          <textarea
            className="textarea"
            value={block.code}
            onChange={(event) => onChange({ code: event.target.value })}
            rows={8}
            spellCheck={false}
            style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
            aria-label="Code"
          />
          <input
            className="input"
            value={block.caption}
            onChange={(event) => onChange({ caption: event.target.value })}
            placeholder="Optional caption"
            aria-label="Caption"
          />
        </>
      );
    case 'flowchart':
      return (
        <>
          <input
            className="input"
            value={block.title}
            onChange={(event) => onChange({ title: event.target.value })}
            placeholder="Flowchart title"
            aria-label="Flowchart title"
          />
          <textarea
            className="textarea"
            value={block.code}
            onChange={(event) => onChange({ code: event.target.value })}
            rows={8}
            spellCheck={false}
            style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
            placeholder="Pseudocode that will be drawn as a flowchart"
            aria-label="Flowchart source"
          />
          <input
            className="input"
            value={block.caption}
            onChange={(event) => onChange({ caption: event.target.value })}
            placeholder="Optional caption"
            aria-label="Caption"
          />
        </>
      );
    case 'quiz':
      return (
        <>
          <textarea
            className="textarea"
            value={block.question}
            onChange={(event) => onChange({ question: event.target.value })}
            rows={2}
            placeholder="Question"
            aria-label="Quiz question"
          />
          <div className="stack" style={{ gap: 6 }}>
            {block.options.map((option, index) => (
              <div className="option-row" key={index}>
                <input
                  type="radio"
                  name={`answer-${block.id}`}
                  checked={block.answerIndex === index}
                  onChange={() => onChange({ answerIndex: index })}
                  aria-label={`Mark option ${index + 1} as correct`}
                />
                <input
                  type="text"
                  value={option}
                  onChange={(event) =>
                    onChange({
                      options: block.options.map((entry, optionIndex) =>
                        optionIndex === index ? event.target.value : entry,
                      ),
                    })
                  }
                  placeholder={`Option ${index + 1}`}
                  aria-label={`Option ${index + 1}`}
                />
              </div>
            ))}
          </div>
          <textarea
            className="textarea"
            value={block.explanation}
            onChange={(event) => onChange({ explanation: event.target.value })}
            rows={2}
            placeholder="Explanation shown after answering"
            aria-label="Quiz explanation"
          />
        </>
      );
    case 'challenge':
      return (
        <>
          <div className="row">
            <input
              className="input"
              value={block.title}
              onChange={(event) => onChange({ title: event.target.value })}
              placeholder="Challenge title"
              aria-label="Challenge title"
            />
            <select
              className="select"
              value={block.language}
              onChange={(event) => onChange({ language: event.target.value as Language })}
              style={{ width: 140 }}
              aria-label="Challenge language"
            >
              {LANGUAGES.map((language) => (
                <option key={language.value} value={language.value}>
                  {language.label}
                </option>
              ))}
            </select>
            <input
              className="input"
              type="number"
              min={0}
              max={500}
              value={block.xp}
              onChange={(event) => onChange({ xp: Number(event.target.value) || 0 })}
              style={{ width: 90 }}
              aria-label="XP reward"
            />
          </div>
          <textarea
            className="textarea"
            value={block.brief}
            onChange={(event) => onChange({ brief: event.target.value })}
            rows={3}
            placeholder="What should the student build?"
            aria-label="Challenge brief"
          />
          <textarea
            className="textarea"
            value={block.starterCode}
            onChange={(event) => onChange({ starterCode: event.target.value })}
            rows={6}
            spellCheck={false}
            style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
            aria-label="Starter code"
          />
          <div className="field">
            <label className="field-label">Hints (one per line)</label>
            <textarea
              className="textarea"
              value={block.hints.join('\n')}
              onChange={(event) => onChange({ hints: event.target.value.split(/\r?\n/) })}
              rows={2}
              placeholder="A nudge that does not give away the answer"
            />
          </div>
          <div className="field">
            <label className="field-label">Tests</label>
            <TestEditor tests={block.tests} onChange={(tests) => onChange({ tests })} />
          </div>
        </>
      );
    default:
      return null;
  }
}

