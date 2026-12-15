'use client';

import { useState } from 'react';
import { ArrowLeftRight, Check, Copy, Info, Play, TriangleAlert } from 'lucide-react';
import type { Language } from '@/lib/lang/ast';
import { convertWithRepair, parse } from '@/lib/lang';
import { buildFlowchart } from '@/lib/flowchart/build';
import { CodeBlock } from '@/components/CodeBlock';
import { FlowchartView } from '@/components/FlowchartView';
import { useToast } from '@/components/ui/Toast';
import { copyText } from '@/lib/utils';

interface ConverterProps {
  code: string;
  language: Language;
  onUseCode: (code: string, language: Language) => void;
  onOpenInLab: (code: string, language: Language) => void;
}

type Target = Language | 'flowchart';

const TARGETS: Array<{ value: Target; label: string }> = [
  { value: 'pseudocode', label: 'Pseudocode' },
  { value: 'python', label: 'Python' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'flowchart', label: 'Flowchart' },
];

export function Converter({ code, language, onUseCode, onOpenInLab }: ConverterProps) {
  const toast = useToast();
  const [target, setTarget] = useState<Target>(language === 'python' ? 'cpp' : 'python');
  const [result, setResult] = useState<ReturnType<typeof convertWithRepair> | null>(null);

  const run = (selected: Target = target, announce = true) => {
    const conversionLanguage: Language = selected === 'flowchart' ? 'pseudocode' : selected;
    const conversion = convertWithRepair(code, language, conversionLanguage);
    setResult(conversion);
    if (!announce) return;
    const label = TARGETS.find((entry) => entry.value === selected)?.label ?? selected;
    if (!conversion.ok) {
      toast({
        title: 'Conversion needs attention',
        message: conversion.diagnostics[0]?.message ?? 'Review the diagnostics before using this result.',
        tone: 'error',
      });
    } else if (conversion.sourceRepaired) {
      toast({
        title: `Repaired source and converted to ${label}`,
        message: `${conversion.repairEdits} correction${conversion.repairEdits === 1 ? '' : 's'} applied before conversion.`,
        tone: 'success',
      });
    } else {
      toast({ title: `Converted to ${label}`, tone: 'success' });
    }
  };

  const errors = (result?.diagnostics ?? []).filter((diagnostic) => diagnostic.severity === 'error');
  const warnings = (result?.diagnostics ?? []).filter((diagnostic) => diagnostic.severity !== 'error');
  const resultLanguage: Language = target === 'flowchart' ? 'pseudocode' : target;
  const chart =
    target === 'flowchart' && result?.ok
      ? buildFlowchart(parse(result.code, 'pseudocode').program)
      : null;

  return (
    <div className="stack" style={{ gap: 12, padding: 12 }}>
      <div className="convert-targets">
        <div className="seg convert-seg">
          {TARGETS.map((entry) => (
            <button
              key={entry.value}
              type="button"
              className={target === entry.value ? 'on' : ''}
              onClick={() => {
                setTarget(entry.value);
                run(entry.value, false);
              }}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-primary btn-sm" data-testid="convert-run" onClick={() => run()}>
          <ArrowLeftRight size={14} /> Convert
        </button>
      </div>

      <p className="tiny" style={{ margin: 0 }}>
        Selecting a target repairs the source and converts immediately. Every generated result is
        re-parsed, so broken output is never applied. Source is treated as <b>{language}</b>.
      </p>

      {result ? (
        <>
          <div className="row">
            <span className={`badge ${result.ok ? 'success' : 'warning'}`}>
              {result.ok ? <Check size={11} /> : <TriangleAlert size={11} />}
              {result.ok ? 'Converted' : 'Review needed'}
            </span>
            {result.sourceRepaired ? <span className="badge success">Source repaired</span> : null}
            <span className="tiny">{result.code.split('\n').length} lines</span>
            <div style={{ marginLeft: 'auto' }} className="row">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={async () => {
                  const ok = await copyText(result.code);
                  toast({ title: ok ? 'Copied converted code' : 'Copy failed', tone: ok ? 'success' : 'error' });
                }}
              >
                <Copy size={13} /> Copy
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onUseCode(result.code, resultLanguage)}
                disabled={!result.ok}
                title={result.ok ? undefined : 'Fix the listed errors before using this result'}
              >
                <ArrowLeftRight size={13} /> Use as source
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onOpenInLab(result.code, resultLanguage)}
                disabled={!result.ok}
                title={result.ok ? undefined : 'Fix the listed errors before running this result'}
              >
                <Play size={13} /> Run
              </button>
            </div>
          </div>

          {chart ? (
            <div className="panel" style={{ padding: 8 }}>
              <FlowchartView chart={chart} height={360} />
            </div>
          ) : null}

          <CodeBlock
            code={result.code}
            language={resultLanguage}
            title={target === 'flowchart' ? 'flowchart.pseudo' : `converted.${resultLanguage === 'pseudocode' ? 'pseudo' : resultLanguage}`}
            maxHeight={360}
          />

          {!result.ok ? (
            <div className="notice">
              <TriangleAlert size={14} />
              <span>This result is not safe to apply. Fix the errors and convert again.</span>
            </div>
          ) : null}

          {errors.length > 0 || warnings.length > 0 ? (
            <div className="stack" style={{ gap: 6 }}>
              {errors.concat(warnings).slice(0, 5).map((diagnostic, index) => (
                <div className="notice" key={`${diagnostic.line}-${index}`}>
                  <Info size={14} />
                  <span>
                    Line {diagnostic.line}: {diagnostic.message}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <div className="empty" style={{ padding: '26px 12px' }}>
          <div className="empty-icon">
            <ArrowLeftRight size={20} />
          </div>
          <b>Repair, convert, verify</b>
          <p>Pick Pseudocode, Python, C, C++ or Flowchart. The source is repaired and the result is parsed before it can be used.</p>        </div>
      )}
    </div>
  );
}

