/**
 * Sketch contracts: shape recognition and single-stroke handwriting.
 * All coordinates are in canvas pixels, origin top-left.
 */

export interface Point {
  x: number;
  y: number;
  /** Optional timestamp, used to split handwriting input into glyphs. */
  t?: number;
}

export interface Stroke {
  id?: string;
  points: Point[];
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ShapeKind =
  | 'line'
  | 'arrow'
  | 'rectangle'
  | 'ellipse'
  | 'diamond'
  | 'triangle'
  | 'freeform';

export interface RecognizedShape {
  kind: ShapeKind;
  confidence: number;
  bounds: Bounds;
  /** Cleaned geometry, ready for snapping/drawing. */
  points: Point[];
  /** For rectangles/ellipses/diamonds/triangles. */
  center: Point;
  /** For lines/arrows. */
  from: Point;
  to: Point;
}

export interface GlyphTemplate {
  label: string;
  points: Point[];
}

export interface GlyphMatch {
  label: string;
  confidence: number;
  /** Raw $1 recognizer distance (0 = perfect). */
  distance: number;
}

export interface GlyphResult {
  text: string;
  matches: GlyphMatch[][];
  /** Average confidence across recognized glyphs. */
  confidence: number;
}
