'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Eraser,
  PenLine,
  ScanLine,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Wand2,
} from 'lucide-react';
import type { Point, RecognizedShape, Stroke } from '@/lib/sketch/types';
import { DEFAULT_GLYPH_TEMPLATES, recognizeHandwriting, recognizeShapes } from '@/lib/sketch';
import { useToast } from '@/components/ui/Toast';

interface SmartBoardProps {
  onInsert: (text: string, runNow?: boolean) => void;
}

const INK = '#8db4ff';

function shapePoints(shape: RecognizedShape): string {
  return shape.points.map((point) => `${point.x},${point.y}`).join(' ');
}

export function SmartBoard({ onInsert }: SmartBoardProps) {
  const toast = useToast();
  const svgRef = useRef<SVGSVGElement>(null);
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen');
  const [mode, setMode] = useState<'shapes' | 'text'>('shapes');
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [current, setCurrent] = useState<Point[]>([]);
  const [shapes, setShapes] = useState<RecognizedShape[]>([]);
  const [text, setText] = useState('');
  const [confidence, setConfidence] = useState(0);
  const [tidy, setTidy] = useState(true);
  const [busy, setBusy] = useState(false);

  // Pointer events can arrive faster than React re-renders. Keep the live ink
  // in refs so a fast stroke is never dropped on pointerup.
  const strokesRef = useRef<Stroke[]>([]);
  const currentRef = useRef<Point[]>([]);
  const drawingRef = useRef(false);
  const erasingRef = useRef(false);

  const replaceStrokes = useCallback((next: Stroke[]) => {
    strokesRef.current = next;
    setStrokes(next);
  }, []);

  const pointFromEvent = useCallback((event: React.PointerEvent<SVGSVGElement>): Point => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const matrix = svg.getScreenCTM();
    if (!matrix) return { x: 0, y: 0 };
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const transformed = point.matrixTransform(matrix.inverse());
    return { x: transformed.x, y: transformed.y, t: Date.now() };
  }, []);

  const recognizeText = useCallback((nextStrokes: Stroke[]) => {
    if (nextStrokes.length === 0) {
      setText('');
      setConfidence(0);
      return;
    }
    const result = recognizeHandwriting(nextStrokes, DEFAULT_GLYPH_TEMPLATES);
    setText(result.text.replace(/↵/g, '\n'));
    setConfidence(result.confidence);
  }, []);

  const finishStroke = useCallback(
    (strokePoints: Point[]) => {
      if (strokePoints.length < 2) return;
      const stroke: Stroke = { id: `stroke-${Date.now()}`, points: strokePoints };
      const next = [...strokesRef.current, stroke];
      replaceStrokes(next);
      if (mode === 'text') recognizeText(next);
      else setShapes([]);
    },
    [mode, recognizeText, replaceStrokes],
  );

  const eraseAt = (point: Point) => {
    const existing = strokesRef.current;
    const next = existing.filter(
      (stroke) => !stroke.points.some((entry) => Math.hypot(entry.x - point.x, entry.y - point.y) < 14),
    );
    if (next.length !== existing.length) {
      replaceStrokes(next);
      if (mode === 'text') recognizeText(next);
      setShapes([]);
    }
  };

  const undo = () => {
    const next = strokesRef.current.slice(0, -1);
    replaceStrokes(next);
    if (mode === 'text') recognizeText(next);
    setShapes([]);
  };

  const clear = () => {
    replaceStrokes([]);
    currentRef.current = [];
    setCurrent([]);
    setShapes([]);
    setText('');
    setConfidence(0);
  };

  const recognize = () => {
    const existing = strokesRef.current;
    if (existing.length === 0) {
      toast({ title: 'Nothing to recognise yet', message: 'Draw a few shapes first.', tone: 'info' });
      return;
    }
    setBusy(true);
    try {
      const found = recognizeShapes(existing);
      const useful = found.filter((shape) => shape.kind !== 'freeform' && shape.confidence >= 0.45);
      setShapes(useful);
      if (useful.length === 0) {
        toast({ title: 'No clear shapes found', tone: 'info', message: 'Try larger, closed shapes.' });
      } else {
        toast({
          title: `${useful.length} shape${useful.length === 1 ? '' : 's'} recognised`,
          message: 'Open the tidy view to see them snapped to clean geometry.',
          tone: 'success',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const insert = (value: string, runNow = false) => {
    if (!value.trim()) {
      toast({ title: 'Nothing to insert', tone: 'info' });
      return;
    }
    onInsert(value, runNow);
    if (!runNow) {
      toast({ title: 'Sent to the editor', message: 'Your handwriting is now code.', tone: 'success' });
    }
  };

  const recognizedLabel = useMemo(() => {
    const counts = new Map<string, number>();
    shapes.forEach((shape) => counts.set(shape.kind, (counts.get(shape.kind) ?? 0) + 1));
    return Array.from(counts.entries())
      .map(([kind, count]) => `${count} ${kind}`)
      .join(' · ');
  }, [shapes]);

  return (
    <div className="board">
      <div>
        <div className="board-stage dark">
          <div className="board-grid" />
          <div className="board-toolbar">
            <button
              type="button"
              className={`board-tool${tool === 'pen' ? ' on' : ''}`}
              onClick={() => setTool('pen')}
            >
              <PenLine size={13} /> Pen
            </button>
            <button
              type="button"
              className={`board-tool${tool === 'eraser' ? ' on' : ''}`}
              onClick={() => setTool('eraser')}
            >
              <Eraser size={13} /> Eraser
            </button>
            <span style={{ width: 1, height: 18, background: 'var(--border)' }} />
            <button
              type="button"
              className={`board-tool${mode === 'shapes' ? ' on' : ''}`}
              onClick={() => {
                if (mode === 'text' && strokesRef.current.length > 0) {
                  clear();
                  toast({
                    title: 'Canvas cleared',
                    message: 'Shape mode starts from a clean board.',
                    tone: 'info',
                  });
                }
                setMode('shapes');
                setText('');
                setConfidence(0);
              }}
            >
              <ScanLine size={13} /> Shapes
            </button>
            <button
              type="button"
              data-testid="board-handwriting"
              className={`board-tool${mode === 'text' ? ' on' : ''}`}
              onClick={() => {
                if (mode === 'shapes' && strokesRef.current.length > 0) {
                  clear();
                  toast({
                    title: 'Canvas cleared',
                    message: 'Handwriting mode starts from a clean board.',
                    tone: 'info',
                  });
                }
                setMode('text');
                setShapes([]);
                recognizeText(strokesRef.current);
              }}
            >
              <Type size={13} /> Handwriting
            </button>
            <div className="spacer" />
            <button type="button" className="board-tool" onClick={undo} disabled={strokes.length === 0}>
              <Undo2 size={13} /> Undo
            </button>
            <button type="button" className="board-tool" onClick={clear} disabled={strokes.length === 0}>
              <Trash2 size={13} /> Clear
            </button>
          </div>

          <svg
            ref={svgRef}
            className="board-canvas"
            viewBox="0 0 1000 700"
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label="SmartBoard drawing surface"
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              const point = pointFromEvent(event);
              if (tool === 'eraser') {
                erasingRef.current = true;
                eraseAt(point);
                return;
              }
              drawingRef.current = true;
              currentRef.current = [point];
              setCurrent([point]);
            }}
            onPointerMove={(event) => {
              const point = pointFromEvent(event);
              if (erasingRef.current) {
                if (event.buttons === 0) erasingRef.current = false;
                else {
                  eraseAt(point);
                  return;
                }
              }
              if (!drawingRef.current) return;
              const previous = currentRef.current;
              const last = previous[previous.length - 1];
              if (last && Math.hypot(point.x - last.x, point.y - last.y) < 2.2) return;
              const next = [...previous, point];
              currentRef.current = next;
              setCurrent(next);
            }}
            onPointerUp={(event) => {
              erasingRef.current = false;
              if (!drawingRef.current) return;
              const point = pointFromEvent(event);
              const finished = [...currentRef.current, point];
              currentRef.current = [];
              setCurrent([]);
              drawingRef.current = false;
              finishStroke(finished);
            }}
            onPointerCancel={() => {
              erasingRef.current = false;
              currentRef.current = [];
              setCurrent([]);
              drawingRef.current = false;
            }}
            onPointerLeave={() => {
              erasingRef.current = false;
              if (!drawingRef.current) return;
              const finished = currentRef.current;
              currentRef.current = [];
              setCurrent([]);
              drawingRef.current = false;
              finishStroke(finished);
            }}
            style={{ cursor: tool === 'eraser' ? 'cell' : 'crosshair' }}
          >
            <rect x="0" y="0" width="1000" height="700" fill="transparent" />

            {strokes.map((stroke, index) => (
              <polyline
                key={stroke.id ?? index}
                points={stroke.points.map((point) => `${point.x},${point.y}`).join(' ')}
                fill="none"
                stroke={INK}
                strokeWidth={2.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={tidy && shapes.length > 0 ? 0.18 : 0.95}
              />
            ))}

            {current.length > 0 ? (
              <polyline
                points={current.map((point) => `${point.x},${point.y}`).join(' ')}
                fill="none"
                stroke={INK}
                strokeWidth={2.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}

            {tidy
              ? shapes.map((shape, index) => {
                  if (shape.kind === 'line' || shape.kind === 'arrow') {
                    return (
                      <g key={`clean-${index}`}>
                        <line
                          x1={shape.from.x}
                          y1={shape.from.y}
                          x2={shape.to.x}
                          y2={shape.to.y}
                          stroke="#22d3ee"
                          strokeWidth={2.6}
                          strokeLinecap="round"
                          markerEnd={shape.kind === 'arrow' ? 'url(#board-arrow)' : undefined}
                        />
                      </g>
                    );
                  }
                  return (
                    <polygon
                      key={`clean-${index}`}
                      points={shapePoints(shape)}
                      fill="rgba(91,140,255,0.12)"
                      stroke="#5b8cff"
                      strokeWidth={2.2}
                      strokeLinejoin="round"
                    />
                  );
                })
              : null}

            <defs>
              <marker id="board-arrow" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto">
                <path d="M0,0 L9,4.5 L0,9 z" fill="#22d3ee" />
              </marker>
            </defs>
          </svg>

          <div className="board-hint">
            {mode === 'text'
              ? 'Write one character per stroke · pen up between letters'
              : 'Draw rectangles, circles, diamonds, triangles, lines and arrows'}
          </div>
        </div>
      </div>

      <div className="board-side">
        {mode === 'shapes' ? (
          <>
            <div className="panel">
              <div className="panel-head" style={{ padding: '11px 13px' }}>
                <div>
                  <div className="panel-title">
                    <Wand2 size={15} /> Shape correction
                  </div>
                  <div className="panel-sub">Snap ink to clean geometry</div>
                </div>
              </div>
              <div className="panel-body" style={{ padding: 12 }}>
                <div className="row">
                  <button type="button" className="btn btn-primary btn-sm" data-testid="board-recognise" onClick={recognize} disabled={busy}>
                    <Sparkles size={13} /> {busy ? 'Reading…' : 'Recognise'}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm${tidy ? ' btn-soft' : ''}`}
                    onClick={() => setTidy((value) => !value)}
                  >
                    Tidy {tidy ? 'on' : 'off'}
                  </button>
                </div>
                {shapes.length > 0 ? (
                  <>
                    <div className="recognized" style={{ marginTop: 10 }}>
                      {shapes.map((shape, index) => (
                        <div className="recognized-item" key={`${shape.kind}-${index}`}>
                          <ScanLine size={14} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <b>{shape.kind}</b>
                            <span>
                              {Math.round(shape.confidence * 100)}% · {Math.round(shape.bounds.width)}×
                              {Math.round(shape.bounds.height)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="tiny" style={{ marginTop: 8 }}>
                      {recognizedLabel}
                    </p>
                  </>
                ) : (
                  <p className="tiny" style={{ marginTop: 10 }}>
                    Draw, then recognise. Closed shapes become rectangles, ellipses, diamonds or triangles;
                    straight strokes become lines and arrows.
                  </p>
                )}
              </div>
            </div>

            <div className="panel">
              <div className="panel-head" style={{ padding: '11px 13px' }}>
                <div className="panel-title">
                  <ArrowUpRight size={15} /> From board to code
                </div>
              </div>
              <div className="panel-body" style={{ padding: 12 }}>
                <p className="tiny">
                  Use Handwriting mode to write pseudocode on the board, then send it straight to the editor
                  and run it.
                </p>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ marginTop: 8 }}
                  onClick={() => {
                    setMode('text');
                    recognizeText(strokesRef.current);
                  }}
                >
                  <Type size={13} /> Switch to handwriting
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="panel">
              <div className="panel-head" style={{ padding: '11px 13px' }}>
                <div>
                  <div className="panel-title">
                    <Type size={15} /> Handwriting
                  </div>
                  <div className="panel-sub">
                    {DEFAULT_GLYPH_TEMPLATES.length} single-stroke templates
                  </div>
                </div>
                {text ? <span className="badge success">{Math.round(confidence * 100)}%</span> : null}
              </div>
              <div className="panel-body" style={{ padding: 12 }}>
                <div className="handwriting-out" data-testid="handwriting-out" aria-live="polite">
                  {text || <span className="muted">Write letters, digits or symbols…</span>}
                </div>
                <div className="row" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const next = strokesRef.current.slice(0, -1);
                      replaceStrokes(next);
                      recognizeText(next);
                    }}
                    disabled={!text}
                  >
                    Backspace
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setText((value) => `${value} `)} disabled={!text}>
                    Space
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      replaceStrokes([]);
                      setText('');
                      setConfidence(0);
                    }}
                    disabled={!text}
                  >
                    Reset text
                  </button>
                </div>
                <div className="row" style={{ gap: 6, marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ flex: 1 }}
                    data-testid="handwriting-insert"
                    onClick={() => insert(text)}
                    disabled={!text.trim()}
                  >
                    <ArrowUpRight size={13} /> Insert
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    data-testid="handwriting-fix-run"
                    onClick={() => insert(text, true)}
                    disabled={!text.trim()}
                  >
                    <Wand2 size={13} /> Repair &amp; Run
                  </button>
                </div>
                <p className="tiny" style={{ marginTop: 8 }}>
                  Tips: use CAPITAL letters, draw large, and lift the pen between characters. Add
                  punctuation with the symbol glyphs.
                </p>
              </div>
            </div>
            <div className="panel">
              <div className="panel-head" style={{ padding: '11px 13px' }}>
                <div className="panel-title">
                  <ScanLine size={15} /> What is recognised
                </div>
              </div>
              <div className="panel-body" style={{ padding: 12 }}>
                <p className="tiny">
                  Result: <b style={{ color: 'var(--text)' }}>{text || '—'}</b>
                </p>
                <p className="tiny">
                  Average confidence {Math.round(confidence * 100)}%. If a character is wrong, use
                  Backspace and redraw it.
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}













