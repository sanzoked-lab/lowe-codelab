'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Code2,
  Copy,
  Gauge,
  Play,
  RotateCcw,
  Sigma,
  Sparkles,
  Variable,
} from 'lucide-react';
import { DEFAULT_FORMULA, buildFormula, type FormulaInput } from '@/lib/formula/generate';
import { copyText } from '@/lib/utils';
import { CodeBlock } from '@/components/CodeBlock';
import { useToast } from '@/components/ui/Toast';

interface FormulaStudioProps {
  onUseProgram: (code: string, visualise: boolean) => void;
}

const PRESETS: Array<{ label: string; input: FormulaInput }> = [
  { label: 'Sum 1–5', input: DEFAULT_FORMULA },
  {
    label: 'Compound growth',
    input: {
      formula: 'balance = balance * 1.1',
      increment: 'year = year + 1',
      initial: 'balance = 100\nyear = 1',
      loopMode: 'repeat',
      repeat: 5,
      condition: '',
      output: 'balance',
    },
  },
  {
    label: 'Countdown product',
    input: {
      formula: 'product = product * n',
      increment: 'n = n - 1',
      initial: 'product = 1\nn = 4',
      loopMode: 'while',
      repeat: 4,
      condition: 'n >= 1',
      output: 'product',
    },
  },
  {
    label: 'Every other value',
    input: {
      formula: 'total = total + value',
      increment: 'value = value + 2',
      initial: 'total = 0\nvalue = 1',
      loopMode: 'repeat',
      repeat: 4,
      condition: '',
      output: 'total',
    },
  },
];

function InlineCode({ text }: { text: string }) {
  const parts = text.split('`');
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? <code key={index}>{part}</code> : <span key={index}>{part}</span>,
      )}
    </>
  );
}

export function FormulaStudio({ onUseProgram }: FormulaStudioProps) {
  const toast = useToast();
  const [input, setInput] = useState<FormulaInput>(DEFAULT_FORMULA);
  const result = useMemo(() => buildFormula(input), [input]);

  const update = (patch: Partial<FormulaInput>) => setInput((current) => ({ ...current, ...patch }));

  return (
    <div className="formula-studio">
      <section className="card pad formula-form">
        <div className="eyebrow">
          <Sigma size={12} /> FORMULA → CODE
        </div>
        <h2 className="formula-title">Write the rule. We build the loop.</h2>
        <p className="formula-intro">
          Enter the assignment you want repeated and the step that advances it. Lowe CodeLab writes the
          program, runs it and explains every moving part.
        </p>

        <div className="formula-presets" aria-label="Formula examples">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="chip"
              onClick={() => {
                setInput(preset.input);
                toast({ title: `${preset.label} loaded`, tone: 'info', duration: 1800 });
              }}
            >
              <Sparkles size={11} /> {preset.label}
            </button>
          ))}
        </div>

        <div className="field">
          <label className="field-label" htmlFor="formula-assignment">
            Formula · repeated every pass
          </label>
          <textarea
            id="formula-assignment"
            className="input formula-mono"
            rows={2}
            value={input.formula}
            onChange={(event) => update({ formula: event.target.value })}
            placeholder="total = total + i"
            spellCheck={false}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="formula-increment">
            Increment · runs after the formula
          </label>
          <input
            id="formula-increment"
            className="input formula-mono"
            value={input.increment}
            onChange={(event) => update({ increment: event.target.value })}
            placeholder="i = i + 1 or i++"
            spellCheck={false}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="formula-initial">
            Starting values · one per line
          </label>
          <textarea
            id="formula-initial"
            className="input formula-mono"
            rows={3}
            value={input.initial}
            onChange={(event) => update({ initial: event.target.value })}
            placeholder={'total = 0\ni = 1'}
            spellCheck={false}
          />
        </div>

        <div className="field">
          <span className="field-label">Loop control</span>
          <div className="seg" style={{ width: '100%' }}>
            <button
              type="button"
              className={input.loopMode === 'repeat' ? 'on' : ''}
              style={{ flex: 1 }}
              onClick={() => update({ loopMode: 'repeat' })}
            >
              Repeat a number of times
            </button>
            <button
              type="button"
              className={input.loopMode === 'while' ? 'on' : ''}
              style={{ flex: 1 }}
              onClick={() => update({ loopMode: 'while' })}
            >
              While a condition is true
            </button>
          </div>
        </div>

        {input.loopMode === 'repeat' ? (
          <div className="field">
            <label className="field-label" htmlFor="formula-repeat">
              Repeat count
            </label>
            <input
              id="formula-repeat"
              className="input"
              type="number"
              min={1}
              max={1000}
              value={input.repeat}
              onChange={(event) => update({ repeat: Number(event.target.value) || 1 })}
            />
          </div>
        ) : (
          <div className="field">
            <label className="field-label" htmlFor="formula-condition">
              While condition
            </label>
            <input
              id="formula-condition"
              className="input formula-mono"
              value={input.condition}
              onChange={(event) => update({ condition: event.target.value })}
              placeholder="i <= 5"
              spellCheck={false}
            />
          </div>
        )}

        <div className="field">
          <label className="field-label" htmlFor="formula-output">
            Print when finished
          </label>
          <input
            id="formula-output"
            className="input formula-mono"
            value={input.output}
            onChange={(event) => update({ output: event.target.value })}
            placeholder="total"
            spellCheck={false}
          />
        </div>

        <div className="notice">
          <ArrowRight size={14} />
          <span>
            Each pass applies the formula first, then the increment. Initial values are set once before the
            loop.
          </span>
        </div>
      </section>

      <div className="formula-result">
        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">
                <Code2 size={16} /> Generated program
              </div>
              <div className="panel-sub">
                Live preview · {result.code ? `${result.code.split('\n').length} lines` : 'waiting for valid input'}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={!result.code}
              onClick={async () => {
                const ok = await copyText(result.code);
                toast({ title: ok ? 'Program copied' : 'Copy failed', tone: ok ? 'success' : 'error' });
              }}
            >
              <Copy size={13} /> Copy
            </button>
          </div>
          <div style={{ padding: 12 }}>
            {result.code ? (
              <CodeBlock code={result.code} language="pseudocode" title="formula-studio.pseudo" maxHeight={330} />
            ) : (
              <div className="formula-empty">
                <Sigma size={22} />
                <b>Your loop will appear here</b>
                <p>Complete the formula and increment to generate valid pseudocode.</p>
              </div>
            )}
          </div>
        </div>

        <section className="card pad formula-details">
          <div className="formula-details-head">
            <div>
              <div className="eyebrow">
                <Gauge size={12} /> DETAILS
              </div>
              <h3>{result.ok ? 'This is what the program does' : 'Almost there'}</h3>
            </div>
            <span className={`badge ${result.ok ? 'success' : 'warning'}`}>
              {result.ok ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
              {result.ok ? 'Runs' : 'Needs attention'}
            </span>
          </div>

          <p className="formula-summary">{result.summary}</p>

          <div className="formula-metrics">
            <div className="formula-metric">
              <span>Loop</span>
              <b>{result.loop.label}</b>
            </div>
            <div className="formula-metric">
              <span>Iterations</span>
              <b>{result.loop.iterations ?? '—'}</b>
            </div>
            <div className="formula-metric">
              <span>Output</span>
              <b>{result.execution.output.length > 0 ? result.execution.output.join(' / ') : '—'}</b>
            </div>
            <div className="formula-metric">
              <span>Complexity</span>
              <b>{result.complexity}</b>
            </div>
          </div>

          {result.errors.length > 0 ? (
            <div className="stack" style={{ gap: 6 }}>
              {result.errors.map((error) => (
                <div key={error} className="notice formula-error">
                  <AlertTriangle size={14} /> <span>{error}</span>
                </div>
              ))}
            </div>
          ) : null}

          {result.warnings.length > 0 ? (
            <div className="stack" style={{ gap: 6 }}>
              {result.warnings.map((warning) => (
                <div key={warning} className="notice">
                  <AlertTriangle size={14} /> <span>{warning}</span>
                </div>
              ))}
            </div>
          ) : null}

          {result.variables.length > 0 ? (
            <div className="formula-block">
              <div className="formula-block-title">
                <Variable size={13} /> Variables at the end
              </div>
              <div className="formula-vars">
                {result.variables.map((variable) => (
                  <span key={variable.name} className="formula-var">
                    {variable.name} <b>= {variable.value}</b>
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {result.explanation.length > 0 ? (
            <div className="formula-block">
              <div className="formula-block-title">Step by step</div>
              <ol className="formula-explain">
                {result.explanation.map((step) => (
                  <li key={step}>
                    <InlineCode text={step} />
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          <div className="formula-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!result.code}
              onClick={() => onUseProgram(result.code, false)}
            >
              <Code2 size={15} /> Open in Code Lab
            </button>
            <button
              type="button"
              className="btn"
              disabled={!result.ok}
              onClick={() => onUseProgram(result.code, true)}
            >
              <Play size={15} /> Visualise execution
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setInput(DEFAULT_FORMULA)}
            >
              <RotateCcw size={14} /> Reset example
            </button>
          </div>

          <div className="tiny formula-steps">
            {result.execution.steps > 0 ? `${result.execution.steps} interpreter steps · ` : ''}
            {result.execution.error ? result.execution.error : 'No runtime errors.'}
          </div>
        </section>
      </div>
    </div>
  );
}

