'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Code2,
  Copy,
  Gauge,
  PenTool,
  Play,
  RotateCcw,
  Sigma,
  Sparkles,
  TriangleAlert,
  Wand2,
  Workflow,
} from 'lucide-react';
import type { Language } from '@/lib/lang/ast';
import type { Diagnostic } from '@/lib/lang/ast';
import type { Diagnostic as DiagnosticType } from '@/lib/lang/ast';
import { LANGUAGE_LABELS } from '@/lib/lang/ast';
import { SAMPLE_PROGRAMS, convertWithRepair, detectLanguage, parse } from '@/lib/lang';
import { runProgram } from '@/lib/runtime/interpreter';
import { programNeedsInput } from '@/lib/runtime/needs-input';
import type { RunResult } from '@/lib/runtime/types';
import type { RepairResult } from '@/lib/lang/repair';
import { repairProgram } from '@/lib/lang/repair';
import { buildFlowchart } from '@/lib/flowchart/build';
import { actions, useAppData } from '@/lib/data/store';
import { navigate } from '@/lib/router';
import { copyText } from '@/lib/utils';
import { useToast } from '@/components/ui/Toast';
import { CodeEditor } from '@/components/CodeEditor';
import { Converter } from '@/components/lab/Converter';
import { Visualizer } from '@/components/lab/Visualizer';
import { Tutor } from '@/components/lab/Tutor';
import { FlowchartView } from '@/components/FlowchartView';
import { SmartBoard } from '@/components/SmartBoard';
import { FormulaStudio } from '@/components/formula/FormulaStudio';
import { FlowchartBuilder } from '@/components/flowchart/FlowchartBuilder';
import { NativeRunner } from '@/components/lab/NativeRunner';
import { RepairPanel } from '@/components/lab/RepairPanel';

type SideTab = 'convert' | 'trace' | 'flow' | 'tutor';
type ConvertTarget = Language | 'flowchart';

interface LabScreenProps {
  initialTab?: string;
}

const SIDE_TABS: Array<{ id: SideTab; label: string; icon: typeof Gauge }> = [
  { id: 'convert', label: 'Convert', icon: ArrowLeftRight },
  { id: 'trace', label: 'Visualise', icon: Gauge },
  { id: 'flow', label: 'Flowchart', icon: Workflow },
  { id: 'tutor', label: 'Tutor', icon: Sparkles },
];

function diagnosticLabel(diagnostic: Diagnostic): string {
  return `Line ${diagnostic.line}: ${diagnostic.message}`;
}

export function LabScreen({ initialTab }: LabScreenProps) {
  const data = useAppData();
  const toast = useToast();
  const [mode, setMode] = useState<'code' | 'board' | 'formula'>(
    initialTab === 'board' ? 'board' : initialTab === 'formula' ? 'formula' : 'code',
  );
  const [language, setLanguage] = useState<Language>(data.workspace.language);
  const [code, setCode] = useState(data.workspace.drafts[data.workspace.language] ?? SAMPLE_PROGRAMS[data.workspace.language]);
  const [inputs, setInputs] = useState(data.workspace.inputs);
  const [sideTab, setSideTab] = useState<SideTab>(
    initialTab === 'tutor' ? 'tutor' : initialTab === 'trace' ? 'trace' : initialTab === 'flow' ? 'flow' : 'convert',
  );
  const [result, setResult] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [flowchartOpen, setFlowchartOpen] = useState(false);
  const [repair, setRepair] = useState<RepairResult | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticType[]>([]);

  const latest = useRef({ code, language, inputs });
  latest.current = { code, language, inputs };

  useEffect(() => {
    if (initialTab === 'board') {
      setMode('board');
      return;
    }
    if (initialTab === 'formula') {
      setMode('formula');
      return;
    }
    if (initialTab && ['convert', 'trace', 'flow', 'tutor'].includes(initialTab)) {
      setMode('code');
      setSideTab(initialTab as SideTab);
      return;
    }
    setMode('code');
  }, [initialTab]);

  useEffect(() => {
    const timer = setTimeout(() => {
      actions.updateDraft(language, code);
      actions.updateWorkspace({ inputs });
    }, 450);
    return () => clearTimeout(timer);
  }, [code, language, inputs]);

  useEffect(
    () => () => {
      actions.updateDraft(latest.current.language, latest.current.code);
      actions.updateWorkspace({ inputs: latest.current.inputs });
    },
    [],
  );

  const parsed = useMemo(() => parse(code, language), [code, language]);
  const flowErrors = parsed.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  const chart = useMemo(() => buildFlowchart(parsed.program), [parsed.program]);
  const detected = useMemo(() => detectLanguage(code), [code]);
  const needsInput = useMemo(() => programNeedsInput(parsed.program), [parsed.program]);

  const switchLanguage = (next: Language) => {
    if (next === language) return;
    actions.updateDraft(language, code);
    actions.updateWorkspace({ language: next });
    setLanguage(next);
    setCode(data.workspace.drafts[next] ?? SAMPLE_PROGRAMS[next]);
    setResult(null);
    setDiagnostics([]);
    setRepair(null);
  };

  const convertTo = (target: ConvertTarget) => {
    const conversion = convertWithRepair(code, language, target === 'flowchart' ? 'pseudocode' : target);
    if (!conversion.ok) {
      setDiagnostics(conversion.diagnostics);
      toast({
        title: 'Conversion needs attention',
        message: conversion.diagnostics.find((entry) => entry.severity === 'error')?.message ?? 'Fix the source code and try again.',
        tone: 'error',
      });
      return;
    }
    const nextLanguage: Language = target === 'flowchart' ? 'pseudocode' : target;
    actions.updateDraft(language, code);
    setCode(conversion.code);
    setLanguage(nextLanguage);
    actions.updateDraft(nextLanguage, conversion.code);
    actions.updateWorkspace({ language: nextLanguage });
    setResult(null);
    setDiagnostics([]);
    setRepair(null);
    setSideTab(target === 'flowchart' ? 'flow' : 'convert');
    toast({
      title: target === 'flowchart' ? 'Flowchart ready' : `Converted to ${LANGUAGE_LABELS[nextLanguage]}`,
      message: conversion.sourceRepaired ? 'The source was repaired automatically before conversion.' : undefined,
      tone: 'success',
    });
  };

  const run = (openTrace = false, sourceOverride?: string, languageOverride?: Language) => {
    setRunning(true);
    let source = sourceOverride ?? code;
    const sourceLanguage = languageOverride ?? language;
    let repairResult: RepairResult | null = null;

    {
      repairResult = repairProgram(source, sourceLanguage);
      if (repairResult.changed) {
        source = repairResult.code;
        setCode(source);
        actions.updateDraft(sourceLanguage, source);
        setRepair(repairResult);
      } else {
        setRepair(null);
      }
    }

    const current = parse(source, sourceLanguage);
    const errors = current.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
    setDiagnostics(current.diagnostics);
    if (errors.length > 0) {
      setResult(null);
      setRunning(false);
      if (openTrace) setSideTab('trace');
      toast({
        title: repairResult?.changed ? 'One more fix needed' : 'Fix the syntax first',
        message: diagnosticLabel(errors[0]),
        tone: 'error',
      });
      return;
    }
    const execution = runProgram(current.program, {
      inputs: inputs
        .split(/\r?\n/)
        .filter((line) => line.trim().length > 0),
      maxSteps: 5000,
    });
    setResult(execution);
    setRunning(false);
    if (openTrace) setSideTab('trace');
    if (!execution.ok) {
      toast({
        title: 'Runtime error',
        message: execution.error ?? 'The program stopped early.',
        tone: 'error',
      });
    } else {
      toast({
        title: repairResult?.changed ? 'Completed and ran' : 'Program finished',
        message: repairResult?.changed
          ? `${execution.stepsExecuted} steps · auto-fixed ${repairResult.edits.length} spot${repairResult.edits.length === 1 ? '' : 's'}`
          : `${execution.stepsExecuted} steps · ${execution.output.length} output line${
              execution.output.length === 1 ? '' : 's'
            }`,
        tone: 'success',
      });
    }
  };
  const setStudioMode = (next: 'code' | 'board' | 'formula') => {
    setMode(next);
    navigate('lab', undefined, next === 'code' ? undefined : next);
  };

  const insertFromBoard = (text: string, runNow = false) => {
    const sample = SAMPLE_PROGRAMS[language].trim();
    const untouched = code.trim().length === 0 || code.trim() === sample;
    const next = untouched ? text : `${code.replace(/\s+$/, '')}\n${text}`;
    setCode(next);
    setRepair(null);
    setResult(null);
    setDiagnostics([]);
    setStudioMode('code');
    if (runNow) {
      setLanguage('pseudocode');
      actions.updateWorkspace({ language: 'pseudocode' });
      run(false, next, 'pseudocode');
    }
  };

  const useGeneratedProgram = (nextCode: string, visualise: boolean) => {
    setCode(nextCode);
    setLanguage('pseudocode');
    actions.updateWorkspace({ language: 'pseudocode' });
    setResult(null);
    setDiagnostics([]);
    setRepair(null);
    setStudioMode('code');
    if (visualise) {
      run(true, nextCode, 'pseudocode');
    } else {
      toast({
        title: 'Program loaded into the Code Lab',
        message: 'Run it, convert it or step through the trace.',
        tone: 'success',
      });
    }
  };

  const revertRepair = () => {
    if (!repair) return;
    setCode(repair.original);
    setRepair(null);
    setResult(null);
    setDiagnostics([]);
    actions.updateDraft(repair.language, repair.original);
    toast({ title: 'Auto-fix undone', tone: 'info' });
  };

  const detectedLabel = LANGUAGE_LABELS[detected];

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="lab-head">
        <div>
          <div className="eyebrow">
            {mode === 'board'
              ? 'SMART WHITEBOARD'
              : mode === 'formula'
                ? 'TEACHER TOOL · FORMULA → CODE'
                : 'INTELLIGENT WORKSPACE'}
          </div>
          <h1>
            {mode === 'board'
              ? 'SmartBoard studio'
              : mode === 'formula'
                ? 'Formula studio'
                : data.role === 'teacher'
                  ? 'Teacher studio'
                  : 'Code Lab'}
          </h1>
          <p>
            {mode === 'board'
              ? 'Draw an algorithm or write code by hand. Shapes snap to clean geometry; handwriting becomes editable text.'
              : mode === 'formula'
                ? 'Write the formula and the increment. Get a complete loop program, execution output, variables and a step-by-step explanation instantly.'
                : 'Write it, run it, watch it think, then translate it to Python, C or C++ — with a tutor that helps without spoiling.'}
          </p>
        </div>
        <div className="row">
          {mode !== 'code' ? (
            <button type="button" className="btn" onClick={() => setStudioMode('code')}>
              <ArrowLeft size={15} /> Back to code
            </button>
          ) : null}
          {mode !== 'formula' && data.role === 'teacher' ? (
            <button type="button" className="btn" onClick={() => setStudioMode('formula')}>
              <Sigma size={15} /> Formula studio
            </button>
          ) : null}
          {mode !== 'board' ? (
            <button type="button" className="btn" onClick={() => setStudioMode('board')}>
              <PenTool size={15} /> SmartBoard
            </button>
          ) : null}
        </div>
      </div>

      {mode === 'board' ? (
        <SmartBoard onInsert={insertFromBoard} />
      ) : mode === 'formula' ? (
        <FormulaStudio onUseProgram={useGeneratedProgram} />
      ) : (
        <div className="lab-grid">
          <div className="lab-main">
            <div className="workbench">
              <div className="workbench-head">
                <label className="lang-select">
                  <Code2 size={13} />
                  <select
                    value={language}
                    onChange={(event) => switchLanguage(event.target.value as Language)}
                    aria-label="Source language"
                  >
                    {(Object.keys(LANGUAGE_LABELS) as Language[]).map((entry) => (
                      <option key={entry} value={entry}>
                        {LANGUAGE_LABELS[entry]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="lang-select">
                  <ArrowLeftRight size={13} />
                  <select
                    value=""
                    onChange={(event) => {
                      const next = event.target.value as ConvertTarget;
                      if (next) convertTo(next);
                    }}
                    aria-label="Convert to"
                    data-testid="convert-to"
                  >
                    <option value="">Convert to…</option>
                    {(Object.keys(LANGUAGE_LABELS) as Language[]).map((entry) => (
                      <option key={entry} value={entry}>
                        {LANGUAGE_LABELS[entry]}
                      </option>
                    ))}
                    <option value="flowchart">Flowchart</option>
                  </select>
                </label>
                {detected !== language ? (
                  <button
                    type="button"
                    className="badge warning"
                    title="Switch the editor to the detected language"
                    onClick={() => switchLanguage(detected)}
                  >
                    Looks like {detectedLabel} · use it
                  </button>
                ) : (
                  <span className="badge success">Detected: {detectedLabel}</span>
                )}
                <div className="spacer" />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setCode(SAMPLE_PROGRAMS[language]);
                    setResult(null);
                    setDiagnostics([]);
                    toast({ title: 'Sample loaded', tone: 'info' });
                  }}
                >
                  <RotateCcw size={13} /> Sample
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={async () => {
                    const ok = await copyText(code);
                    toast({ title: ok ? 'Code copied' : 'Copy failed', tone: ok ? 'success' : 'error' });
                  }}
                >
                  <Copy size={13} /> Copy
                </button>
              </div>

              <div className="lab-editor-wrap">
                <CodeEditor
                  value={code}
                  onChange={(next) => {
                    setCode(next);
                    setRepair(null);
                  }}
                  language={language}
                  minHeight={360}
                  ariaLabel="Program source"
                />
              </div>

              <div className="lab-actions">
                <button type="button" className="btn btn-primary" data-testid="run-program" onClick={() => run(false)} disabled={running}>
                  <Play size={15} /> {running ? 'Running…' : 'Run'}
                </button>
                <button type="button" className="btn" data-testid="visualise-program" onClick={() => run(true)} disabled={running}>
                  <Gauge size={15} /> Visualise
                </button>
                <button
                  type="button"
                  className="btn"
                  data-testid="repair-program"
                  onClick={() => run(false)}
                  disabled={running}
                  title="Complete missing format and logic, then run the repaired program"
                >
                  <Wand2 size={15} /> Repair &amp; Run
                </button>
                <NativeRunner code={code} language={language} stdin={inputs} />
                <span className="tiny">
                  {code.split('\n').length} lines · {language}
                </span>
              </div>

              {repair ? <RepairPanel result={repair} role={data.role} onRevert={revertRepair} /> : null}

              {needsInput ? (
                <div className="input-strip">
                  <label htmlFor="program-input">Program input · one value per line</label>
                  <textarea
                    id="program-input"
                    value={inputs}
                    onChange={(event) => setInputs(event.target.value)}
                    spellCheck={false}
                    placeholder={'4\n7'}
                  />
                </div>
              ) : null}
            </div>

            <div className="workbench">
              <div className="console-head">
                <span className="dot" style={{ background: result ? (result.ok ? 'var(--success)' : 'var(--danger)') : 'var(--faint)' }} />
                Output
                <span className="spacer" />
                <span className="tiny">
                  {result
                    ? result.ok
                      ? `${result.stepsExecuted} steps`
                      : `stopped at line ${result.errorLine ?? '?'}`
                    : 'not run yet'}
                </span>
              </div>
              <pre className="output-console" tabIndex={0} aria-label="Program output">
                {!result ? (
                  <span className="out-muted">Press Run to execute the program. Output appears here, line by line.</span>
                ) : (
                  <>
                    {result.output.length > 0 ? (
                      <span className="out-ok">{result.output.join('\n')}</span>
                    ) : (
                      <span className="out-muted">(no output)</span>
                    )}
                    {!result.ok && result.error ? (
                      <span className="out-err">{`\n\n${result.error}`}</span>
                    ) : null}
                  </>
                )}
              </pre>
              {diagnostics.filter((diagnostic) => diagnostic.severity === 'error').length > 0 ? (
                <div style={{ padding: 10 }}>
                  {diagnostics
                    .filter((diagnostic) => diagnostic.severity === 'error')
                    .slice(0, 4)
                    .map((diagnostic, index) => (
                      <div className="notice" key={`${diagnostic.line}-${index}`} style={{ marginBottom: 6 }}>
                        <TriangleAlert size={14} />
                        <span>{diagnosticLabel(diagnostic)}</span>
                      </div>
                    ))}
                </div>
              ) : null}
            </div>
          </div>

          <div className="lab-side">
            <div className="panel">
              <div className="workbench-head" style={{ padding: 8 }}>
                <div className="tabs" style={{ width: '100%' }}>
                  {SIDE_TABS.map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        className={sideTab === tab.id ? 'on' : ''}
                        data-testid={`lab-tab-${tab.id}`} onClick={() => setSideTab(tab.id)}
                        style={{ flex: 1, justifyContent: 'center' }}
                      >
                        <Icon size={13} /> {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {sideTab === 'convert' ? (
                <Converter
                  code={code}
                  language={language}
                  onUseCode={(nextCode, nextLanguage) => {
                    setCode(nextCode);
                    setLanguage(nextLanguage);
                    actions.updateWorkspace({ language: nextLanguage });
                    setResult(null);
                    setDiagnostics([]);
                    toast({ title: 'Converted code is now the source', tone: 'success' });
                  }}
                  onOpenInLab={(nextCode, nextLanguage) => {
                    setCode(nextCode);
                    setLanguage(nextLanguage);
                    actions.updateWorkspace({ language: nextLanguage });
                    run(false, nextCode, nextLanguage);
                  }}
                />
              ) : sideTab === 'trace' ? (
                <Visualizer
                  code={code}
                  language={language}
                  result={result}
                  onRun={() => run(false)}
                  running={running}
                />
              ) : sideTab === 'flow' ? (
                <div className="stack" style={{ gap: 10, padding: 12 }}>
                  <div className="row">
                    <span className="badge brand">
                      <Workflow size={11} /> Live from code
                    </span>
                    <span className="tiny">{chart.nodes.length} nodes</span>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      style={{ marginLeft: 'auto' }}
                      onClick={() => setFlowchartOpen(true)}
                    >
                      <Workflow size={13} /> Build a flowchart
                    </button>
                  </div>
                  <FlowchartView chart={chart} height={470} />
                  {flowErrors.length > 0 ? (
                    <div className="notice">
                      <TriangleAlert size={14} />
                      <span>{diagnosticLabel(flowErrors[0])}</span>
                    </div>
                  ) : (
                    <p className="tiny">
                      Decisions show Yes/No branches. Loops point back to their condition.
                    </p>
                  )}
                </div>
              ) : (
                <div className="lab-tutor">
                  <Tutor
                    code={code}
                    language={language}
                    output={result?.output}
                    error={result && !result.ok ? result.error : null}
                    onUseCode={(nextCode, nextLanguage) => {
                      setCode(nextCode);
                      setLanguage(nextLanguage);
                      actions.updateWorkspace({ language: nextLanguage });
                      setResult(null);
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <FlowchartBuilder
        open={flowchartOpen}
        onClose={() => setFlowchartOpen(false)}
        onUseProgram={useGeneratedProgram}
      />
    </div>
  );
}











