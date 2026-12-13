'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Gauge,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  Terminal,
} from 'lucide-react';
import type { RunResult } from '@/lib/runtime/types';
import type { Language } from '@/lib/lang/ast';
import { CodeBlock } from '@/components/CodeBlock';

interface VisualizerProps {
  code: string;
  language: Language;
  result: RunResult | null;
  onRun: () => void;
  running: boolean;
}

export function Visualizer({ code, language, result, onRun, running }: VisualizerProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const steps = result?.steps ?? [];

  useEffect(() => {
    setStepIndex(0);
    setPlaying(false);
  }, [result]);

  useEffect(() => {
    if (!playing) return;
    if (stepIndex >= steps.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      setStepIndex((current) => Math.min(current + 1, steps.length - 1));
    }, 760 / speed);
    return () => clearTimeout(timer);
  }, [playing, stepIndex, steps.length, speed]);

  const step = steps[Math.min(stepIndex, Math.max(0, steps.length - 1))];
  const previous = stepIndex > 0 ? steps[stepIndex - 1] : null;

  const changedNames = useMemo(() => {
    if (!step) return new Set<string>();
    if (!previous) return new Set(Object.keys(step.variables));
    return new Set(
      Object.keys(step.variables).filter(
        (name) => JSON.stringify(previous.variables[name]) !== JSON.stringify(step.variables[name]),
      ),
    );
  }, [step, previous]);

  if (!result) {
    return (
      <div className="viz">
        <div className="empty" style={{ flex: 1 }}>
          <div className="empty-icon">
            <Gauge size={22} />
          </div>
          <b>Run your program to see it think</b>
          <p>
            The visualizer executes pseudocode, Python, C and C++ step by step: variables, branches,
            loops and output.
          </p>
          <button type="button" className="btn btn-primary" onClick={onRun} disabled={running}>
            <Play size={15} /> {running ? 'Running…' : 'Run & visualise'}
          </button>
        </div>
      </div>
    );
  }

  const failed = !result.ok;

  return (
    <div className="viz">
      <div className="viz-controls">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => {
            if (stepIndex >= steps.length - 1) setStepIndex(0);
            setPlaying((value) => !value);
          }}
          disabled={steps.length <= 1}
        >
          {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            setPlaying(false);
            setStepIndex(0);
          }}
          aria-label="Reset trace"
          title="Reset"
        >
          <SkipBack size={15} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            setPlaying(false);
            setStepIndex((current) => Math.max(0, current - 1));
          }}
          aria-label="Previous step"
          title="Previous step"
        >
          <ChevronLeft size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            setPlaying(false);
            setStepIndex((current) => Math.min(steps.length - 1, current + 1));
          }}
          aria-label="Next step"
          title="Next step"
        >
          <ChevronRight size={16} />
        </button>
        <span className="step-count">
          step {Math.min(stepIndex + 1, steps.length)} / {steps.length}
        </span>
        <div className="speed">
          <span>{speed}×</span>
          <input
            className="range"
            type="range"
            min={0.5}
            max={4}
            step={0.5}
            value={speed}
            onChange={(event) => setSpeed(Number(event.target.value))}
            aria-label="Playback speed"
          />
        </div>
      </div>

      <div className="viz-desc">
        <b>{step?.line ?? '—'}</b>
        <span>
          {step?.description ?? 'No trace available.'}
          {failed && result.error ? (
            <span style={{ display: 'block', color: 'var(--danger)', marginTop: 3 }}>{result.error}</span>
          ) : null}
        </span>
      </div>

      <div className="viz-body">
        <div className="viz-code">
          <CodeBlock
            code={code}
            language={language}
            highlightLineNumber={step?.line ?? null}
            lineNumbers={false}
            maxHeight={260}
          />
        </div>
        <div className="viz-vars">
          <h4>Variables</h4>
          {step && Object.keys(step.variables).length > 0 ? (
            Object.entries(step.variables).map(([name, value]) => (
              <div key={name} className={`var-row${changedNames.has(name) ? ' changed' : ''}`}>
                <span className="name">{name}</span>
                <span className="val">
                  {Array.isArray(value) ? `[${value.join(', ')}]` : String(value)}
                </span>
              </div>
            ))
          ) : (
            <p className="tiny">No variables yet.</p>
          )}
          <h4 style={{ marginTop: 14 }}>
            <Terminal size={10} style={{ display: 'inline', marginRight: 4 }} />
            Output
          </h4>
          <pre
            className="tiny"
            style={{
              margin: 0,
              whiteSpace: 'pre-wrap',
              fontFamily: 'var(--font-mono)',
              color: 'var(--text)',
              minHeight: 20,
            }}
          >
            {step?.output.length ? step.output.join('\n') : '—'}
          </pre>
        </div>
      </div>

      <div className="viz-foot">
        <input
          className="timeline range"
          type="range"
          min={0}
          max={Math.max(0, steps.length - 1)}
          value={Math.min(stepIndex, steps.length - 1)}
          onChange={(event) => {
            setPlaying(false);
            setStepIndex(Number(event.target.value));
          }}
          aria-label="Trace position"
        />
        <span className="badge">{steps.length} steps</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onRun} disabled={running}>
          <RotateCcw size={13} /> Re-run
        </button>
      </div>
    </div>
  );
}
