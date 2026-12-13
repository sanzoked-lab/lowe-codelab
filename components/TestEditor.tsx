'use client';

import { Plus, Trash2 } from 'lucide-react';
import type { TestCase } from '@/lib/runtime/types';
import { makeId } from '@/lib/data/store';

interface TestEditorProps {
  tests: TestCase[];
  onChange: (tests: TestCase[]) => void;
}

export function TestEditor({ tests, onChange }: TestEditorProps) {
  const update = (id: string, patch: Partial<TestCase>) => {
    onChange(tests.map((test) => (test.id === id ? { ...test, ...patch } : test)));
  };

  const add = () => {
    onChange([
      ...tests,
      {
        id: makeId('test'),
        name: `Test ${tests.length + 1}`,
        inputs: [],
        expectedOutput: [''],
        hidden: false,
      },
    ]);
  };

  return (
    <div className="test-editor">
      {tests.map((test, index) => (
        <div className="test-editor-row" key={test.id}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <input
              value={test.name}
              onChange={(event) => update(test.id, { name: event.target.value })}
              placeholder={`Test ${index + 1} name`}
              aria-label="Test name"
            />
            <textarea
              value={test.inputs.join('\n')}
              onChange={(event) =>
                update(test.id, {
                  inputs: event.target.value.split(/\r?\n/).filter((line, i, all) => line !== '' || i < all.length - 1),
                })
              }
              placeholder="Inputs, one per line"
              aria-label="Test inputs"
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <textarea
              value={test.expectedOutput.join('\n')}
              onChange={(event) =>
                update(test.id, {
                  expectedOutput: event.target.value
                    .split(/\r?\n/)
                    .filter((line, i, all) => line !== '' || i < all.length - 1),
                })
              }
              placeholder="Expected output, one line per line"
              aria-label="Expected output"
            />
            <label className="tiny row" style={{ gap: 5 }}>
              <input
                type="checkbox"
                checked={Boolean(test.hidden)}
                onChange={(event) => update(test.id, { hidden: event.target.checked })}
              />
              Hidden from students
            </label>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Remove test"
            onClick={() => onChange(tests.filter((entry) => entry.id !== test.id))}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      <button type="button" className="btn btn-ghost btn-sm" onClick={add} style={{ alignSelf: 'flex-start' }}>
        <Plus size={14} /> Add test case
      </button>
    </div>
  );
}
