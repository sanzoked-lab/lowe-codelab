'use client';

import { useRef } from 'react';
import type { Language } from '@/lib/lang/ast';

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language: Language;
  minHeight?: number;
  readOnly?: boolean;
  ariaLabel?: string;
  highlightLine?: number | null;
}

export function CodeEditor({
  value,
  onChange,
  language,
  minHeight = 300,
  readOnly = false,
  ariaLabel = 'Code editor',
  highlightLine,
}: CodeEditorProps) {
  const gutterRef = useRef<HTMLDivElement>(null);
  const lines = value.split('\n');

  const insertAtCursor = (text: string) => {
    const element = document.activeElement as HTMLTextAreaElement | null;
    if (!element || element.tagName !== 'TEXTAREA') {
      onChange(value + text);
      return;
    }
    element.setRangeText(text, element.selectionStart, element.selectionEnd, 'end');
    onChange(element.value);
  };

  return (
    <div className="editor" style={{ minHeight }}>
      <div className="editor-body" style={{ minHeight }}>
        <div className="gutter" ref={gutterRef} aria-hidden="true">
          {lines.map((_, index) => (
            <span key={index} className={highlightLine === index + 1 ? 'hl' : ''}>
              {index + 1}
            </span>
          ))}
        </div>
        <textarea
          className="code-input"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onScroll={(event) => {
            if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop;
          }}
          onKeyDown={(event) => {
            if (event.key === 'Tab') {
              event.preventDefault();
              insertAtCursor('  ');
            }
          }}
          readOnly={readOnly}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          aria-label={ariaLabel}
          style={readOnly ? { opacity: 0.85 } : undefined}
        />
      </div>
      <div className="editor-foot">
        <span className="dot" />
        <span>{language === 'pseudocode' ? 'pseudocode' : language === 'cpp' ? 'c++' : language}</span>
        <span>·</span>
        <span>{lines.length} lines</span>
        <span>·</span>
        <span>{value.length} chars</span>
        <span style={{ marginLeft: 'auto' }}>{readOnly ? 'read only' : 'Tab inserts 2 spaces'}</span>
      </div>
    </div>
  );
}
