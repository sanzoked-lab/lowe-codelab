'use client';

import { useEffect, useState } from 'react';
import { Save, X } from 'lucide-react';
import type { Assignment } from '@/lib/data/types';
import type { Language } from '@/lib/lang/ast';
import { actions, useAppData } from '@/lib/data/store';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { TestEditor } from '@/components/TestEditor';

interface AssignmentBuilderProps {
  open: boolean;
  assignment: Assignment | null;
  onClose: () => void;
}

const LANGUAGES: Array<{ value: Language; label: string }> = [
  { value: 'pseudocode', label: 'Pseudocode' },
  { value: 'python', label: 'Python' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
];

function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function AssignmentBuilder({ open, assignment, onClose }: AssignmentBuilderProps) {
  const data = useAppData();
  const toast = useToast();
  const isExisting = assignment ? data.assignments.some((entry) => entry.id === assignment.id) : false;
  const [draft, setDraft] = useState<Assignment | null>(assignment ? structuredClone(assignment) : null);
  const [due, setDue] = useState(toLocalInput(assignment?.dueAt ?? null));

  useEffect(() => {
    if (open && assignment) {
      setDraft(structuredClone(assignment));
      setDue(toLocalInput(assignment.dueAt));
    }
  }, [open, assignment]);

  if (!draft) return null;

  const update = (patch: Partial<Assignment>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));

  const save = (publish?: boolean) => {
    if (!draft.title.trim()) {
      toast({ title: 'Give the assignment a title', tone: 'error' });
      return;
    }
    if (draft.tests.length === 0) {
      toast({ title: 'Add at least one test', message: 'Auto-grading needs a test case.', tone: 'error' });
      return;
    }
    const next: Assignment = {
      ...draft,
      title: draft.title.trim(),
      brief: draft.brief.trim(),
      dueAt: due ? new Date(due).toISOString() : null,
      published: publish ?? draft.published,
    };
    actions.saveAssignment(next);
    toast({
      title: next.published ? 'Assignment published' : 'Assignment saved',
      message: next.published ? 'Students can now submit solutions.' : 'It stays hidden from students.',
      tone: 'success',
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={isExisting ? 'Edit assignment' : 'New assignment'}
      subtitle="Students run the tests themselves, then submit for auto-grading."
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            <X size={15} /> Cancel
          </button>
          <button type="button" className="btn" onClick={() => save(false)}>
            <Save size={15} /> Save
          </button>
          <button type="button" className="btn btn-primary" onClick={() => save(true)}>
            Publish
          </button>
        </>
      }
    >
      <div className="stack" style={{ gap: 14 }}>
        <div className="field">
          <label className="field-label" htmlFor="assignment-title">
            Title
          </label>
          <input
            id="assignment-title"
            className="input"
            value={draft.title}
            onChange={(event) => update({ title: event.target.value })}
            placeholder="e.g. Largest of three"
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="assignment-brief">
            Brief
          </label>
          <textarea
            id="assignment-brief"
            className="textarea"
            value={draft.brief}
            onChange={(event) => update({ brief: event.target.value })}
            rows={3}
            placeholder="Explain exactly what the program must do."
          />
        </div>

        <div className="row">
          <div className="field" style={{ flex: 1, minWidth: 140 }}>
            <label className="field-label" htmlFor="assignment-language">
              Language
            </label>
            <select
              id="assignment-language"
              className="select"
              value={draft.language}
              onChange={(event) => update({ language: event.target.value as Language })}
            >
              {LANGUAGES.map((language) => (
                <option key={language.value} value={language.value}>
                  {language.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ flex: 1, minWidth: 140 }}>
            <label className="field-label" htmlFor="assignment-due">
              Due
            </label>
            <input
              id="assignment-due"
              type="datetime-local"
              className="input"
              value={due}
              onChange={(event) => setDue(event.target.value)}
            />
          </div>
          <div className="field" style={{ width: 100 }}>
            <label className="field-label" htmlFor="assignment-xp">
              XP
            </label>
            <input
              id="assignment-xp"
              className="input"
              type="number"
              min={0}
              max={500}
              value={draft.xp}
              onChange={(event) => update({ xp: Number(event.target.value) || 0 })}
            />
          </div>
          <div className="field" style={{ flex: 1, minWidth: 160 }}>
            <label className="field-label" htmlFor="assignment-lesson">
              Linked lesson
            </label>
            <select
              id="assignment-lesson"
              className="select"
              value={draft.lessonId ?? ''}
              onChange={(event) => update({ lessonId: event.target.value || null })}
            >
              <option value="">No lesson</option>
              {data.lessons.map((lesson) => (
                <option key={lesson.id} value={lesson.id}>
                  {lesson.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="assignment-starter">
            Starter code
          </label>
          <textarea
            id="assignment-starter"
            className="textarea"
            value={draft.starterCode}
            onChange={(event) => update({ starterCode: event.target.value })}
            rows={7}
            spellCheck={false}
            style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
          />
        </div>

        <div className="field">
          <label className="field-label">Tests</label>
          <TestEditor tests={draft.tests} onChange={(tests) => update({ tests })} />
          <p className="tiny">
            Expected output is compared line by line. Inputs are fed to INPUT statements in order.
          </p>
        </div>

        <label className="row" style={{ gap: 8, cursor: 'pointer' }}>
          <span className={`switch${draft.published ? ' on' : ''}`} aria-hidden="true" />
          <span style={{ fontSize: 13, fontWeight: 700 }}>Published to students</span>
          <input
            type="checkbox"
            checked={draft.published}
            onChange={(event) => update({ published: event.target.checked })}
            className="sr-only"
          />
        </label>
      </div>
    </Modal>
  );
}

