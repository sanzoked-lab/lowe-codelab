'use client';

import { useState } from 'react';
import { ArrowLeftRight, Check, Copy, Info, Play, TriangleAlert } from 'lucide-react';
import type { Language } from '@/lib/lang/ast';
import { convert } from '@/lib/lang';
import { CodeBlock } from '@/components/CodeBlock';
import { useToast } from '@/components/ui/Toast';
import { copyText } from '@/lib/utils';

interface ConverterProps {
  code: string;
  language: Language;
  onUseCode: (code: string, language: Language) => void;
  onOpenInLab: (code: string, language: Language) => void;
}

const TARGETS: Array<{ value: Language; label: string }> = [
  { value: 'pseudocode', label: 'Pseudocode' },
  { value: 'python', label: 'Python' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
];

export function Converter({ code, language, onUseCode, onOpenInLab }: ConverterProps) {
  const toast = useToast();
  const [target, setTarget] = useState<Language>(language === 'python' ? 'cpp' : 'python');
  const [result, setResult] = useState<ReturnType<typeof convert> | null>(null);

  const run = () => {
    const conversion = convert(code, language, target);
    setResult(conversion);
    if (!conversion.ok) {
      toast({
        title: 'Converted with warnings',
        message: conversion.diagnostics[0]?.message ?? 'Review the generated code before using it.',
        tone: 'error',
      });
    } else {
      toast({ title: `Converted to ${TARGETS.find((entry) => entry.value === target)?.label}`, tone: 'success' });
    }
  };

  const errors = (result?.diagnostics ?? []).filter((diagnostic) => diagnostic.severity === 'error');
  const warnings = (result?.diagnostics ?? []).filter((diagnostic) => diagnostic.severity !== 'error');

  return (
    <div className="stack" style={{ gap: 12, padding: 12 }}>
      <div className="row">
        <div className="seg">
          {TARGETS.map((entry) => (
            <button
              key={entry.value}
              type="button"
              className={target === entry.value ? 'on' : ''}
              onClick={() => setTarget(entry.value)}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-primary btn-sm" data-testid="convert-run" style={{ marginLeft: 'auto' }} onClick={run}>
          <ArrowLeftRight size={14} /> Convert
        </button>
      </div>

      <p className="tiny" style={{ margin: 0 }}>
        Source is treated as <b>{language}</b>. Conversion preserves loops, conditions, functions and
        arrays where the target can express them.
      </p>

      {result ? (
        <>
          <div className="row">
            <span className={`badge ${result.ok ? 'success' : 'warning'}`}>
              {result.ok ? <Check size={11} /> : <TriangleAlert size={11} />}
              {result.ok ? 'Converted' : 'Review needed'}
            </span>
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
                onClick={() => onUseCode(result.code, target)}
              >
                <ArrowLeftRight size={13} /> Use as source
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onOpenInLab(result.code, target)}
              >
                <Play size={13} /> Run
              </button>
            </div>
          </div>

          <CodeBlock code={result.code} language={target} title={`converted.${target === 'pseudocode' ? 'pseudo' : target}`} maxHeight={360} />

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
          <b>Translate without rewriting</b>
          <p>Pick a target language and convert. Warnings show exactly what could not be translated.</p>
        </div>
      )}
    </div>
  );
}

