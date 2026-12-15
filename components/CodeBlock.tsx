'use client';

import type { Language } from '@/lib/lang/ast';
import { highlightLine } from '@/lib/highlight';

interface CodeBlockProps {
  code: string;
  language: Language;
  title?: string;
  actions?: React.ReactNode;
  highlightLineNumber?: number;
  lineNumbers?: boolean;
  maxHeight?: number;
  className?: string;
}

const LANGUAGE_LABEL: Record<Language, string> = {
  pseudocode: 'pseudocode',
  python: 'python',
  c: 'c',
  cpp: 'c++',
};

export function CodeBlock({
  code,
  language,
  title,
  actions,
  highlightLineNumber,
  lineNumbers = false,
  maxHeight,
  className,
}: CodeBlockProps) {
  const lines = code.replace(/\r\n/g, '\n').split('\n');

  return (
    <div className={`code-shell${className ? ` ${className}` : ''}`}>
      <div className="code-head">
        <div className="code-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <span className="code-title">{title ?? LANGUAGE_LABEL[language]}</span>
        <div className="spacer" />
        {actions}
      </div>
      <pre
        className="code-pre"
        tabIndex={0}
        aria-label={`${LANGUAGE_LABEL[language]} code`}
        style={maxHeight ? { maxHeight, overflow: 'auto' } : undefined}
      >
        <code>
          {lines.map((line, index) => {
            const highlighted = highlightLineNumber === index + 1;
            return (
              <span
                key={`${index}-${line.slice(0, 8)}`}
                className={`code-line${highlighted ? ' hl' : ''}`}
                data-line={index + 1}
              >
                {lineNumbers ? (
                  <span style={{ display: 'inline-block', width: 22, color: 'var(--code-muted)', userSelect: 'none' }}>
                    {index + 1}
                  </span>
                ) : null}
                {line.length === 0 ? ' ' : null}
                {highlightLine(line, language).map((token, tokenIndex) => (
                  <span key={tokenIndex} className={`tok-${token.type}`}>
                    {token.text}
                  </span>
                ))}
              </span>
            );
          })}
        </code>
      </pre>
    </div>
  );
}
