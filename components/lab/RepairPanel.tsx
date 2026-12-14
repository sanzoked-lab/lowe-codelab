'use client';

import { RotateCcw, Wand2 } from 'lucide-react';
import type { RepairKind, RepairResult } from '@/lib/lang/repair';
import { highlightLine } from '@/lib/highlight';

interface RepairPanelProps {
  result: RepairResult;
  role: 'teacher' | 'student';
  onRevert: () => void;
}

const MARK: Record<RepairKind, string> = {
  completed: '+',
  corrected: '~',
  initialized: '*',
};

export function RepairPanel({ result, role, onRevert }: RepairPanelProps) {
  if (!result.changed || result.edits.length === 0) return null;
  const lines = result.code.split('\n');
  const edits = new Map(result.edits.map((edit) => [edit.line, edit]));
  const count = result.edits.length;

  return (
    <section className="repair-panel" aria-label="Automatic code corrections">
      <div className="repair-head">
        <div className="repair-head-copy">
          <b>
            <Wand2 size={14} />{' '}
            {role === 'teacher'
              ? `Repaired format & logic in ${count} section${count === 1 ? '' : 's'}`
              : `I fixed ${count} section${count === 1 ? '' : 's'}`}
          </b>
          <span>
            {role === 'teacher'
              ? 'Hover a coloured line to see the change.'
              : 'Hover or focus a coloured line for what went wrong and how to do it next time.'}
          </span>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onRevert}>
          <RotateCcw size={13} /> Undo auto-fix
        </button>
      </div>

      <div className="repair-legend" aria-hidden="true">
        <span className="repair-swatch completed">+ completed</span>
        <span className="repair-swatch corrected">~ corrected</span>
        <span className="repair-swatch initialized">* value added</span>
      </div>

      <div className="repair-code" role="list">
        {lines.map((line, index) => {
          const edit = edits.get(index + 1);
          const note = edit ? (role === 'teacher' ? edit.message : edit.detail) : '';
          const label = edit
            ? `Line ${index + 1}, ${edit.kind}: ${note}`
            : `Line ${index + 1}`;
          return (
            <div
              key={`${index}-${line}`}
              role="listitem"
              className={`repair-line${edit ? ` ${edit.kind}` : ''}`}
              tabIndex={edit ? 0 : undefined}
              aria-label={label}
              data-repair-kind={edit?.kind ?? 'none'}
            >
              <span className="repair-gutter" aria-hidden="true">
                {edit ? MARK[edit.kind] : ''} {index + 1}
              </span>
              <code>
                {highlightLine(line, result.language).map((token, tokenIndex) => (
                  <span key={tokenIndex} className={`tok-${token.type}`}>
                    {token.text}
                  </span>
                ))}
                {line.length === 0 ? ' ' : null}
              </code>
              {edit ? (
                <span className="repair-tip" role="tooltip">
                  {note}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
