/**
 * Public sketch-recognition API for the SmartBoard.
 *
 * Shapes: classify strokes/groups into line, arrow, rectangle, ellipse,
 * diamond, triangle or freeform. Handwriting: single-stroke $1 recognition of
 * letters, digits and coding symbols.
 */

export type {
  Bounds,
  GlyphMatch,
  GlyphResult,
  GlyphTemplate,
  Point,
  RecognizedShape,
  ShapeKind,
  Stroke,
} from './types';

export { recognizeShapes } from './shapes';
export { recognizeGlyph, recognizeHandwriting } from './handwriting';
export { DEFAULT_GLYPH_TEMPLATES } from './templates';
