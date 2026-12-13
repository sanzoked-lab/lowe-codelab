import { describe, expect, it } from 'vitest';
import { recognizeShapes } from '@/lib/sketch';
import type { Point, Stroke } from '@/lib/sketch';

// ---------------------------------------------------------------------------
// Synthetic stroke helpers (no images, everything is mathematical)
// ---------------------------------------------------------------------------

function makeStroke(points: Point[]): Stroke {
  return { points };
}

function line(a: Point, b: Point, count = 40): Point[] {
  const points: Point[] = [];
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0 : i / (count - 1);
    points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return points;
}

/** Walk the closed polygon `vertices`, emitting `perEdge` samples per edge. */
function polygon(vertices: Point[], perEdge = 12): Point[] {
  const points: Point[] = [];
  for (let i = 0; i < vertices.length; i += 1) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    for (let j = 0; j < perEdge; j += 1) {
      const t = j / perEdge;
      points.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      });
    }
  }
  return points;
}

/** Deterministic LCG so tests never depend on Math.random(). */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** Hand-drawn look: polyline plus bounded random jitter on every sample. */
function jitteredPolygon(
  vertices: Point[],
  perEdge: number,
  amplitude: number,
  seed: number,
): Point[] {
  const random = seededRandom(seed);
  const points: Point[] = [];
  for (let i = 0; i < vertices.length; i += 1) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    for (let j = 0; j < perEdge; j += 1) {
      const t = j / perEdge;
      points.push({
        x: a.x + (b.x - a.x) * t + (random() - 0.5) * 2 * amplitude,
        y: a.y + (b.y - a.y) * t + (random() - 0.5) * 2 * amplitude,
      });
    }
  }
  return points;
}

function ellipseStroke(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  count = 72,
): Point[] {
  const points: Point[] = [];
  for (let i = 0; i < count; i += 1) {
    const t = (i / count) * Math.PI * 2;
    points.push({ x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) });
  }
  return points;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('recognizeShapes', () => {
  it('1. recognizes horizontal, vertical and diagonal strokes as lines', () => {
    const cases: Array<{ from: Point; to: Point }> = [
      { from: { x: 40, y: 120 }, to: { x: 240, y: 120 } },
      { from: { x: 120, y: 40 }, to: { x: 120, y: 240 } },
      { from: { x: 40, y: 40 }, to: { x: 240, y: 240 } },
    ];

    for (const { from, to } of cases) {
      const shapes = recognizeShapes([makeStroke(line(from, to))]);
      expect(shapes).toHaveLength(1);
      const [shape] = shapes;
      expect(shape.kind).toBe('line');
      expect(shape.confidence).toBeGreaterThanOrEqual(0.85);
      expect(shape.from.x).toBeCloseTo(from.x, 0);
      expect(shape.from.y).toBeCloseTo(from.y, 0);
      expect(shape.to.x).toBeCloseTo(to.x, 0);
      expect(shape.to.y).toBeCloseTo(to.y, 0);
      expect(shape.points).toHaveLength(2);
    }
  });

  it('2. recognizes a hand-jittered axis-aligned rectangle', () => {
    const points = jitteredPolygon(
      [
        { x: 40, y: 50 },
        { x: 240, y: 50 },
        { x: 240, y: 190 },
        { x: 40, y: 190 },
      ],
      14,
      2.5,
      7,
    );

    const shapes = recognizeShapes([makeStroke(points)]);
    expect(shapes).toHaveLength(1);
    const [shape] = shapes;
    expect(shape.kind).toBe('rectangle');
    expect(shape.confidence).toBeGreaterThanOrEqual(0.8);
    // Bounds snap back to the (jittered) rectangle's extents.
    expect(Math.abs(shape.bounds.x - 40)).toBeLessThanOrEqual(4);
    expect(Math.abs(shape.bounds.y - 50)).toBeLessThanOrEqual(4);
    expect(Math.abs(shape.bounds.width - 200)).toBeLessThanOrEqual(5);
    expect(Math.abs(shape.bounds.height - 140)).toBeLessThanOrEqual(5);
    expect(shape.points).toHaveLength(4);
  });

  it('3. recognizes a circle / ellipse as an ellipse, not a rectangle', () => {
    const shapes = recognizeShapes([makeStroke(ellipseStroke(200, 160, 110, 80))]);
    expect(shapes).toHaveLength(1);
    const [shape] = shapes;
    expect(shape.kind).toBe('ellipse');
    expect(shape.kind).not.toBe('rectangle');
    expect(shape.confidence).toBeGreaterThanOrEqual(0.85);
    expect(shape.points).toHaveLength(32);
    expect(shape.center.x).toBeCloseTo(200, 0);
    expect(shape.center.y).toBeCloseTo(160, 0);
  });

  it('3b. recognizes a rotated ellipse and a wobbly hand-drawn ellipse', () => {
    const base = ellipseStroke(200, 200, 120, 60);
    const rotated = base.map((p) => {
      const angle = Math.PI / 6;
      const dx = p.x - 200;
      const dy = p.y - 200;
      return {
        x: 200 + dx * Math.cos(angle) - dy * Math.sin(angle),
        y: 200 + dx * Math.sin(angle) + dy * Math.cos(angle),
      };
    });
    const rotatedShapes = recognizeShapes([makeStroke(rotated)]);
    expect(rotatedShapes).toHaveLength(1);
    expect(rotatedShapes[0].kind).toBe('ellipse');

    const wobbly = ellipseStroke(200, 200, 90, 80).map((p, i) => ({
      x: p.x + Math.sin(i * 0.7) * 6,
      y: p.y + Math.cos(i * 1.1) * 6,
    }));
    const wobblyShapes = recognizeShapes([makeStroke(wobbly)]);
    expect(wobblyShapes).toHaveLength(1);
    expect(wobblyShapes[0].kind).toBe('ellipse');
    expect(wobblyShapes[0].confidence).toBeGreaterThanOrEqual(0.8);
  });

  it('4a. recognizes a rotated square as a diamond', () => {
    const points = jitteredPolygon(
      [
        { x: 200, y: 120 },
        { x: 280, y: 200 },
        { x: 200, y: 280 },
        { x: 120, y: 200 },
      ],
      12,
      1.2,
      11,
    );
    const shapes = recognizeShapes([makeStroke(points)]);
    expect(shapes).toHaveLength(1);
    const [shape] = shapes;
    expect(shape.kind).toBe('diamond');
    expect(shape.confidence).toBeGreaterThanOrEqual(0.8);
    expect(shape.points).toHaveLength(4);
  });

  it('4b. recognizes a triangle', () => {
    const points = jitteredPolygon(
      [
        { x: 200, y: 80 },
        { x: 300, y: 300 },
        { x: 100, y: 300 },
      ],
      14,
      1.5,
      19,
    );
    const shapes = recognizeShapes([makeStroke(points)]);
    expect(shapes).toHaveLength(1);
    const [shape] = shapes;
    expect(shape.kind).toBe('triangle');
    expect(shape.confidence).toBeGreaterThanOrEqual(0.8);
    expect(shape.points).toHaveLength(3);
  });

  it('5a. merges a line stem and a V arrowhead into one arrow', () => {
    const stem = makeStroke(line({ x: 60, y: 200 }, { x: 260, y: 200 }, 50));
    const head = makeStroke([
      { x: 242, y: 190 },
      { x: 260, y: 200 },
      { x: 242, y: 210 },
    ]);

    const shapes = recognizeShapes([stem, head]);
    expect(shapes).toHaveLength(1);
    const [shape] = shapes;
    expect(shape.kind).toBe('arrow');
    expect(shape.confidence).toBeGreaterThanOrEqual(0.6);
    expect(shape.from.x).toBeCloseTo(60, 0);
    expect(shape.to.x).toBeCloseTo(260, 0);
    expect(shape.to.y).toBeCloseTo(200, 0);
  });

  it('5b. recognizes a single stroke that folds back into a V head', () => {
    const points = line({ x: 60, y: 200 }, { x: 260, y: 200 }, 30).concat([
      { x: 243, y: 189 },
      { x: 260, y: 200 },
      { x: 243, y: 211 },
    ]);
    const shapes = recognizeShapes([makeStroke(points)]);
    expect(shapes).toHaveLength(1);
    expect(shapes[0].kind).toBe('arrow');
    expect(shapes[0].to.x).toBeCloseTo(260, 0);
  });

  it('5c. does not invent an arrow out of a plain line', () => {
    const shapes = recognizeShapes([
      makeStroke(line({ x: 60, y: 200 }, { x: 260, y: 200 })),
    ]);
    expect(shapes).toHaveLength(1);
    expect(shapes[0].kind).toBe('line');
    expect(shapes[0].kind).not.toBe('arrow');
  });

  it('6. treats a random scribble as freeform or low confidence', () => {
    const random = seededRandom(20240613);
    const points: Point[] = [{ x: 300, y: 300 }];
    let angle = 0.4;
    for (let i = 0; i < 90; i += 1) {
      angle += (random() - 0.5) * 1.6;
      const step = 4 + random() * 8;
      const last = points[points.length - 1];
      points.push({
        x: last.x + Math.cos(angle) * step,
        y: last.y + Math.sin(angle) * step,
      });
    }

    const shapes = recognizeShapes([makeStroke(points)]);
    expect(shapes).toHaveLength(1);
    const [shape] = shapes;
    expect(
      shape.kind === 'freeform' || shape.confidence <= 0.5,
    ).toBe(true);
    expect(shape.confidence).toBeLessThanOrEqual(0.5);
  });

  it('7. treats a tiny 3-point stroke as freeform', () => {
    const shapes = recognizeShapes([
      makeStroke([
        { x: 10, y: 10 },
        { x: 12, y: 13 },
        { x: 10, y: 15 },
      ]),
    ]);
    expect(shapes).toHaveLength(1);
    expect(shapes[0].kind).toBe('freeform');
    expect(shapes[0].confidence).toBeLessThanOrEqual(0.5);
  });

  it('8. returns an empty array for empty input', () => {
    expect(recognizeShapes([])).toEqual([]);
  });

  it('9. merges two half-strokes whose endpoints meet into one closed shape', () => {
    const full = ellipseStroke(200, 160, 100, 70, 72);
    const firstHalf = full.slice(0, 37);
    const secondHalf = full.slice(36);
    const shapes = recognizeShapes([
      makeStroke(firstHalf),
      makeStroke(secondHalf),
    ]);
    expect(shapes).toHaveLength(1);
    expect(shapes[0].kind).toBe('ellipse');
    expect(shapes[0].confidence).toBeGreaterThanOrEqual(0.8);
  });

  it('10. preserves input order and always fills bounds, center, from and to', () => {
    const shapes = recognizeShapes([
      makeStroke(ellipseStroke(240, 180, 70, 70)),
      makeStroke(line({ x: 40, y: 40 }, { x: 140, y: 40 })),
    ]);
    expect(shapes.map((shape) => shape.kind)).toEqual(['ellipse', 'line']);
    for (const shape of shapes) {
      expect(Number.isFinite(shape.bounds.x)).toBe(true);
      expect(Number.isFinite(shape.bounds.y)).toBe(true);
      expect(Number.isFinite(shape.bounds.width)).toBe(true);
      expect(Number.isFinite(shape.bounds.height)).toBe(true);
      expect(Number.isFinite(shape.center.x)).toBe(true);
      expect(Number.isFinite(shape.center.y)).toBe(true);
      expect(Number.isFinite(shape.from.x)).toBe(true);
      expect(Number.isFinite(shape.from.y)).toBe(true);
      expect(Number.isFinite(shape.to.x)).toBe(true);
      expect(Number.isFinite(shape.to.y)).toBe(true);
      expect(shape.points.length).toBeGreaterThan(0);
      expect(shape.confidence).toBeGreaterThan(0);
      expect(shape.confidence).toBeLessThanOrEqual(1);
    }
  });

  it('11. never throws on degenerate input', () => {
    expect(() =>
      recognizeShapes([makeStroke([{ x: 5, y: 5 }])]),
    ).not.toThrow();
    expect(() =>
      recognizeShapes([
        makeStroke([
          { x: 1, y: 1 },
          { x: 1, y: 1 },
          { x: 1, y: 1 },
        ]),
      ]),
    ).not.toThrow();
    expect(() =>
      recognizeShapes([
        makeStroke([
          { x: Number.NaN, y: 0 },
          { x: 10, y: 10 },
          { x: Number.NaN, y: Number.NaN },
        ]),
      ]),
    ).not.toThrow();
    expect(() => recognizeShapes([{ points: [] }])).not.toThrow();
    expect(() =>
      recognizeShapes([{ points: undefined as unknown as Point[] }]),
    ).not.toThrow();

    const single = recognizeShapes([makeStroke([{ x: 5, y: 5 }])]);
    expect(single).toHaveLength(1);
    expect(single[0].kind).toBe('freeform');

    const nan = recognizeShapes([
      makeStroke([
        { x: Number.NaN, y: 0 },
        { x: 10, y: 10 },
      ]),
    ]);
    expect(nan).toHaveLength(1);
    expect(Number.isFinite(nan[0].confidence)).toBe(true);
  });
});
