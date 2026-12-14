'use client';

import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Code2,
  GitBranch,
  Play,
  Plus,
  Repeat,
  Trash2,
  TriangleAlert,
  Wand2,
} from 'lucide-react';
import {
  defaultFlowchartDraft,
  generateFromFlowchart,
  newFlowStep,
  type FlowStep,
  type FlowStepType,
} from '@/lib/flowchart/from-builder';
import { parse } from '@/lib/lang';
import { buildFlowchart } from '@/lib/flowchart/build';
import { CodeBlock } from '@/components/CodeBlock';
import { FlowchartView } from '@/components/FlowchartView';
import { Modal } from '@/components/ui/Modal';

interface FlowchartBuilderProps {
  open: boolean;
  onClose: () => void;
  onUseProgram: (code: string, visualise: boolean) => void;
}

const TYPE_LABEL: Record<FlowStepType, string> = {
  input: 'Input',
  output: 'Output',
  process: 'Process',
  decision: 'Decision',
  while: 'While',
};

const TYPE_PLACEHOLDER: Record<FlowStepType, string> = {
  input: 'variable, e.g. SCORE',
  output: 'expression, e.g. "Pass" or TOTAL',
  process: 'assignment, e.g. TOTAL = TOTAL + 1',
  decision: 'condition, e.g. SCORE >= 50',
  while: 'condition, e.g. N > 0',
};

function updateStep(steps: FlowStep[], id: string, patch: Partial<FlowStep>): FlowStep[] {
  return steps.map((step) => {
    if (step.id === id) return { ...step, ...patch };
    return {
      ...step,
      ...(step.yes ? { yes: updateStep(step.yes, id, patch) } : {}),
      ...(step.no ? { no: updateStep(step.no, id, patch) } : {}),
      ...(step.body ? { body: updateStep(step.body, id, patch) } : {}),
    };
  });
}

function removeStep(steps: FlowStep[], id: string): FlowStep[] {
  return steps
    .filter((step) => step.id !== id)
    .map((step) => ({
      ...step,
      ...(step.yes ? { yes: removeStep(step.yes, id) } : {}),
      ...(step.no ? { no: removeStep(step.no, id) } : {}),
      ...(step.body ? { body: removeStep(step.body, id) } : {}),
    }));
}

function moveStep(steps: FlowStep[], id: string, direction: -1 | 1): FlowStep[] {
  const index = steps.findIndex((step) => step.id === id);
  if (index >= 0) {
    const target = index + direction;
    if (target < 0 || target >= steps.length) return steps;
    const next = [...steps];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    return next;
  }
  return steps.map((step) => ({
    ...step,
    ...(step.yes ? { yes: moveStep(step.yes, id, direction) } : {}),
    ...(step.no ? { no: moveStep(step.no, id, direction) } : {}),
    ...(step.body ? { body: moveStep(step.body, id, direction) } : {}),
  }));
}

function SequenceEditor({
  steps,
  onChange,
  depth,
  branchLabel,
}: {
  steps: FlowStep[];
  onChange: (steps: FlowStep[]) => void;
  depth: number;
  branchLabel?: string;
}) {
  const add = (type: FlowStepType) => onChange([...steps, newFlowStep(type)]);

  return (
    <div className={`flow-seq${depth > 0 ? ' nested' : ''}`}>
      {branchLabel ? <div className="flow-branch-label">{branchLabel}</div> : null}
      {steps.length === 0 ? <div className="flow-empty-seq">No steps yet.</div> : null}
      {steps.map((step, index) => (
        <div className={`flow-step ${step.type}`} key={step.id}>
          <div className="flow-step-head">
            <span className={`flow-step-type ${step.type}`}>{TYPE_LABEL[step.type]}</span>
            <input
              className="flow-step-input"
              value={step.label}
              onChange={(event) => onChange(updateStep(steps, step.id, { label: event.target.value }))}
              placeholder={TYPE_PLACEHOLDER[step.type]}
              aria-label={`Flow step label (${step.type})`}
              spellCheck={false}
            />
            <div className="flow-step-actions">
              <button
                type="button"
                className="icon-btn"
                style={{ width: 26, height: 26 }}
                disabled={index === 0}
                onClick={() => onChange(moveStep(steps, step.id, -1))}
                aria-label="Move step up"
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 26, height: 26 }}
                disabled={index === steps.length - 1}
                onClick={() => onChange(moveStep(steps, step.id, 1))}
                aria-label="Move step down"
              >
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 26, height: 26, color: 'var(--danger)' }}
                onClick={() => onChange(removeStep(steps, step.id))}
                aria-label="Delete step"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
          {step.type === 'decision' ? (
            <div className="flow-branches">
              <SequenceEditor
                steps={step.yes ?? []}
                onChange={(next) => onChange(updateStep(steps, step.id, { yes: next }))}
                depth={depth + 1}
                branchLabel="Yes"
              />
              <SequenceEditor
                steps={step.no ?? []}
                onChange={(next) => onChange(updateStep(steps, step.id, { no: next }))}
                depth={depth + 1}
                branchLabel="No"
              />
            </div>
          ) : null}
          {step.type === 'while' ? (
            <div className="flow-branches single">
              <SequenceEditor
                steps={step.body ?? []}
                onChange={(next) => onChange(updateStep(steps, step.id, { body: next }))}
                depth={depth + 1}
                branchLabel="Repeat while true"
              />
            </div>
          ) : null}
        </div>
      ))}

      <div className="flow-add-row">
        <button type="button" className="chip" onClick={() => add('input')} aria-label="Add input step">
          <Plus size={10} /> Input
        </button>
        <button type="button" className="chip" onClick={() => add('output')} aria-label="Add output step">
          <Plus size={10} /> Output
        </button>
        <button type="button" className="chip" onClick={() => add('process')} aria-label="Add process step">
          <Plus size={10} /> Process
        </button>
        <button type="button" className="chip" onClick={() => add('decision')} aria-label="Add decision step">
          <GitBranch size={10} /> Decision
        </button>
        <button type="button" className="chip" onClick={() => add('while')} aria-label="Add while step">
          <Repeat size={10} /> While
        </button>
      </div>
    </div>
  );
}

export function FlowchartBuilder({ open, onClose, onUseProgram }: FlowchartBuilderProps) {
  const [draft, setDraft] = useState(defaultFlowchartDraft);
  const [previewMode, setPreviewMode] = useState<'diagram' | 'code'>('diagram');
  const generation = useMemo(() => generateFromFlowchart(draft), [draft]);
  const chart = useMemo(() => {
    const parsed = parse(generation.code, 'pseudocode');
    return buildFlowchart(parsed.program);
  }, [generation.code]);

  const useProgram = (visualise: boolean) => {
    if (!generation.ok) return;
    onUseProgram(generation.code, visualise);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Flowchart builder"
      subtitle="Build a diagram from steps and branches. The pseudocode and flowchart update live."
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn"
            disabled={!generation.ok}
            onClick={() => useProgram(false)}
          >
            <Code2 size={15} /> Open in Code Lab
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!generation.ok}
            onClick={() => useProgram(true)}
          >
            <Play size={15} /> Visualise
          </button>
        </>
      }
    >
      <div className="flow-builder">
        <div className="flow-builder-editor">
          <div className="field">
            <label className="field-label" htmlFor="flow-title">
              Flowchart title
            </label>
            <input
              id="flow-title"
              className="input"
              value={draft.title}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            />
          </div>

          <SequenceEditor
            steps={draft.steps}
            onChange={(steps) => setDraft({ ...draft, steps })}
            depth={0}
          />
        </div>

        <div className="flow-builder-preview">
          <div className="flow-builder-meta">
            <span className="badge violet">
              <Wand2 size={11} /> {generation.stepCount} steps
            </span>
            <span className="badge brand">{generation.decisionCount} decisions</span>
            <span className="badge cyan">{generation.loopCount} loops</span>
            <span className={`badge ${generation.ok ? 'success' : 'warning'}`}>
              {generation.ok ? <CheckCircle2 size={11} /> : <TriangleAlert size={11} />}
              {generation.ok ? 'Valid' : 'Fix rules'}
            </span>
          </div>

          {generation.errors.length > 0 ? (
            <div className="stack" style={{ gap: 5 }}>
              {generation.errors.map((error) => (
                <div key={error} className="notice formula-error">
                  <TriangleAlert size={14} /> <span>{error}</span>
                </div>
              ))}
            </div>
          ) : null}

          <div className="seg flow-preview-tabs" aria-label="Flowchart preview mode">
            <button
              type="button"
              className={previewMode === 'diagram' ? 'on' : ''}
              onClick={() => setPreviewMode('diagram')}
            >
              <GitBranch size={12} /> Diagram
            </button>
            <button
              type="button"
              className={previewMode === 'code' ? 'on' : ''}
              onClick={() => setPreviewMode('code')}
            >
              <Code2 size={12} /> Code
            </button>
          </div>

          {previewMode === 'code' ? (
            <CodeBlock
              code={generation.code}
              language="pseudocode"
              title="flowchart.pseudo"
              maxHeight={420}
            />
          ) : (
            <div className="flow-preview-diagram">
              <FlowchartView chart={chart} height={420} autoFit />
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}



