import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GLYPH_TEMPLATES,
  recognizeGlyph,
  recognizeHandwriting,
} from '@/lib/sketch';
import type { GlyphTemplate, Point, Stroke } from '@/lib/sketch';

// ---------------------------------------------------------------------------
// Synthetic stroke helpers
// ---------------------------------------------------------------------------

function makeStroke(points: Point[]): Stroke {
  return { points };
}

function line(a: Point, b: Point, count = 30): Point[] {
  const points: Point[] = [];
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0 : i / (count - 1);
    points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return points;
}

function circle(cx: number, cy: number, radius: number, count = 64): Point[] {
  const points: Point[] = [];
  // Include the closing sample so the stroke describes a full loop.
  for (let i = 0; i < count; i += 1) {
    const t = (i / (count - 1)) * Math.PI * 2;
    points.push({ x: cx + radius * Math.cos(t), y: cy + radius * Math.sin(t) });
  }
  return points;
}

const V_POINTS: Point[] = [
  { x: 110, y: 40 },
  { x: 150, y: 120 },
  { x: 190, y: 40 },
];

const L_POINTS: Point[] = [
  { x: 80, y: 40 },
  { x: 80, y: 120 },
  { x: 140, y: 120 },
];

// A smooth S drawn top-right -> top-left -> middle -> bottom-right -> bottom-left.
const S_POINTS: Point[] = [
  { x: 180, y: 48 },
  { x: 165, y: 36 },
  { x: 140, y: 32 },
  { x: 120, y: 40 },
  { x: 112, y: 54 },
  { x: 124, y: 68 },
  { x: 148, y: 78 },
  { x: 172, y: 90 },
  { x: 180, y: 108 },
  { x: 166, y: 124 },
  { x: 138, y: 128 },
  { x: 112, y: 120 },
];

// Distinctive zigzag trained as a custom '@'.
const CUSTOM_AT: Point[] = [
  { x: 50, y: 10 },
  { x: 80, y: 25 },
  { x: 20, y: 25 },
  { x: 80, y: 45 },
  { x: 20, y: 45 },
  { x: 80, y: 65 },
  { x: 20, y: 65 },
  { x: 50, y: 80 },
  { x: 50, y: 95 },
];

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('recognizeGlyph / recognizeHandwriting', () => {
  it('1. recognizes a perfect circle as O (or 0)', () => {
    const matches = recognizeGlyph(makeStroke(circle(150, 150, 60)));
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.length).toBeLessThanOrEqual(3);
    expect(['O', '0']).toContain(matches[0].label);
    expect(matches[0].confidence).toBeGreaterThanOrEqual(0.85);
    // Sorted best-first.
    for (let i = 1; i < matches.length; i += 1) {
      expect(matches[i].distance).toBeGreaterThanOrEqual(
        matches[i - 1].distance,
      );
    }
  });

  it('2. recognizes a vertical line as 1 or I', () => {
    const matches = recognizeGlyph(
      makeStroke(line({ x: 100, y: 30 }, { x: 100, y: 130 })),
    );
    expect(matches.length).toBeGreaterThan(0);
    expect(['1', 'I']).toContain(matches[0].label);
    expect(matches[0].confidence).toBeGreaterThanOrEqual(0.85);
  });

  it('3. recognizes V, L and S shapes', () => {
    const v = recognizeGlyph(makeStroke(V_POINTS));
    expect(v[0].label).toBe('V');
    expect(v[0].confidence).toBeGreaterThanOrEqual(0.85);

    const l = recognizeGlyph(makeStroke(L_POINTS));
    expect(l[0].label).toBe('L');
    expect(l[0].confidence).toBeGreaterThanOrEqual(0.8);

    const s = recognizeGlyph(makeStroke(S_POINTS));
    expect(s[0].label).toBe('S');
    expect(s[0].confidence).toBeGreaterThanOrEqual(0.7);
  });

  it('4. lets a custom template win over the defaults', () => {
    const custom: GlyphTemplate[] = [{ label: '@', points: CUSTOM_AT }];
    const matches = recognizeGlyph(makeStroke(CUSTOM_AT), custom);
    expect(matches[0].label).toBe('@');
    expect(matches[0].distance).toBeCloseTo(0, 0);
    expect(matches[0].confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('5. recognizes a handwriting line as one glyph per stroke', () => {
    const plusPoints: Point[] = [
      { x: 150, y: 40 },
      { x: 150, y: 60 },
      { x: 150, y: 80 },
      { x: 150, y: 100 },
      { x: 150, y: 120 },
      { x: 150, y: 80 },
      { x: 110, y: 80 },
      { x: 190, y: 80 },
    ];
    const result = recognizeHandwriting([
      makeStroke(V_POINTS),
      makeStroke(line({ x: 100, y: 40 }, { x: 100, y: 120 })),
      makeStroke(plusPoints),
    ]);

    expect(result.text).toHaveLength(3);
    expect(result.matches).toHaveLength(3);
    expect(result.confidence).toBeGreaterThan(0.6);
    expect(result.text[0]).toBe('V');
    expect(result.text[2]).toBe('+');
  });

  it('6. empty handwriting input is empty text with zero confidence', () => {
    const result = recognizeHandwriting([]);
    expect(result).toEqual({ text: '', matches: [], confidence: 0 });
  });

  it('7. default templates cover A-Z, 0-9 and coding symbols', () => {
    const labels = new Set(DEFAULT_GLYPH_TEMPLATES.map((t) => t.label));
    for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      expect(labels.has(letter)).toBe(true);
    }
    for (const digit of '0123456789') {
      expect(labels.has(digit)).toBe(true);
    }
    for (const symbol of ['+', '-', '*', '/', '=', '<', '>', '(', ')', '[', ']', '.', ',', ':', ';', '_', '"', "'", '#']) {
      expect(labels.has(symbol)).toBe(true);
    }
    // Every template is a usable single-stroke polyline.
    for (const template of DEFAULT_GLYPH_TEMPLATES) {
      expect(template.points.length).toBeGreaterThanOrEqual(5);
      expect(template.points.length).toBeLessThanOrEqual(20);
      for (const point of template.points) {
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.x).toBeLessThanOrEqual(100);
        expect(point.y).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeLessThanOrEqual(100);
      }
    }
  });

  it('8. confidence decreases monotonically with distance', () => {
    const up = recognizeGlyph(makeStroke(circle(150, 150, 60)));
    const flat = recognizeGlyph(makeStroke(S_POINTS));
    // A near-perfect match must beat an unrelated shape's best template.
    expect(up[0].distance).toBeLessThan(flat[0].distance);
    expect(up[0].confidence).toBeGreaterThan(flat[0].confidence);
  });

  it('10. keeps defaults available when custom templates are supplied', () => {
    const custom: GlyphTemplate[] = [{ label: '@', points: CUSTOM_AT }];
    expect(recognizeGlyph(makeStroke(CUSTOM_AT), custom)[0].label).toBe('@');
    expect(recognizeGlyph(makeStroke(V_POINTS), custom)[0].label).toBe('V');
    expect(recognizeGlyph(makeStroke(L_POINTS), custom)[0].label).toBe('L');
  });

  it('9. never throws on degenerate glyph input', () => {
    const degenerate: Point[][] = [
      [{ x: 5, y: 5 }],
      [
        { x: 5, y: 5 },
        { x: 5, y: 5 },
        { x: 5, y: 5 },
      ],
      [
        { x: Number.NaN, y: 3 },
        { x: 7, y: Number.POSITIVE_INFINITY },
      ],
      [],
    ];

    for (const points of degenerate) {
      const stroke = makeStroke(points);
      expect(() => recognizeGlyph(stroke)).not.toThrow();
      expect(Array.isArray(recognizeGlyph(stroke))).toBe(true);
      expect(() => recognizeHandwriting([stroke])).not.toThrow();
    }

    const result = recognizeHandwriting([
      makeStroke([{ x: 5, y: 5 }]),
      makeStroke([
        { x: Number.NaN, y: 1 },
        { x: 20, y: 20 },
      ]),
      makeStroke(circle(150, 150, 60)),
    ]);
    expect(() => result).not.toThrow();
    expect(Number.isFinite(result.confidence)).toBe(true);
    expect(result.confidence).toBeGreaterThanOrEqual(0);
    expect(result.confidence).toBeLessThanOrEqual(1);
  });
});
