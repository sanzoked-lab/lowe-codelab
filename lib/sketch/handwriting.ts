/**
 * $1 unistroke handwriting recognizer.
 *
 * Pipeline per glyph: sanitize -> resample to 64 points -> scale uniformly to
 * fit a 100x100 box -> translate so the centroid is at the origin -> rotate to
 * the indicative angle. A candidate is compared against every template at
 * rotation offsets of -45..45 degrees in 2 degree steps and the best average
 * point distance is used.
 *
 * Two pragmatic extensions keep the matcher usable in a classroom:
 *  - a small aspect-ratio prior disambiguates glyphs that $1's indicative-angle
 *    normalization collapses (a vertical line and a hyphen are the same shape
 *    after rotation);
 *  - tiny dot-like strokes short-circuit to `.` before normalization, because
 *    scaling a 4px dot to 100x100 turns it into a loop.
 *
 * Confidence is `exp(-distance / 20)`: strictly decreasing with distance,
 * ~1 for a perfect match and near 0 for a far one.
 */

import type {
  GlyphMatch,
  GlyphResult,
  GlyphTemplate,
  Point,
  Stroke,
} from './types';
import {
  boundsOf,
  centroidOf,
  clamp01,
  resample,
  rotatePoints,
  sanitizePoints,
} from './geometry';
import { DEFAULT_GLYPH_TEMPLATES } from './templates';

const SAMPLE_COUNT = 64;
const ROTATION_RANGE_DEG = 45;
const ROTATION_STEP_DEG = 2;
const ASPECT_WEIGHT = 8;
const CONFIDENCE_SCALE = 20;
const MIN_POINT_GAP = 0.5;

interface CompiledTemplate {
  label: string;
  points: Point[];
  ax: number;
  ay: number;
}

interface NormalizedGlyph {
  points: Point[];
  ax: number;
  ay: number;
}

let defaultCompiled: CompiledTemplate[] | null = null;

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

function normalizeGlyph(raw: Point[]): NormalizedGlyph | null {
  const clean = sanitizePoints(raw, MIN_POINT_GAP);
  if (clean.length < 2) return null;

  const sampled = resample(clean, SAMPLE_COUNT);
  if (sampled.length < 2) return null;

  const bounds = boundsOf(sampled);
  const maxDim = Math.max(bounds.width, bounds.height);
  if (!Number.isFinite(maxDim) || maxDim <= 1e-6) return null;

  // Preserve aspect ratio while fitting the longest side into 100 units.
  const scale = 100 / maxDim;
  const scaled = sampled.map((p) => ({
    x: (p.x - bounds.x) * scale,
    y: (p.y - bounds.y) * scale,
  }));

  const center = centroidOf(scaled);
  const centered = scaled.map((p) => ({
    x: p.x - center.x,
    y: p.y - center.y,
  }));

  // Indicative angle: rotate the first point onto the +x axis.
  const angle = Math.atan2(-centered[0].y, -centered[0].x);
  const rotated = rotatePoints(centered, -angle);

  return {
    points: rotated,
    ax: bounds.width / maxDim,
    ay: bounds.height / maxDim,
  };
}

function compileTemplate(template: GlyphTemplate): CompiledTemplate | null {
  if (!template || typeof template.label !== 'string') return null;
  if (!Array.isArray(template.points)) return null;
  const normalized = normalizeGlyph(template.points);
  if (!normalized) return null;
  return {
    label: template.label,
    points: normalized.points,
    ax: normalized.ax,
    ay: normalized.ay,
  };
}

function getDefaultTemplates(): CompiledTemplate[] {
  if (defaultCompiled) return defaultCompiled;
  const compiled: CompiledTemplate[] = [];
  for (const template of DEFAULT_GLYPH_TEMPLATES) {
    const entry = compileTemplate(template);
    if (entry) compiled.push(entry);
  }
  defaultCompiled = compiled;
  return compiled;
}

/**
 * Custom (user-trained) templates are placed ahead of the defaults. A custom
 * template with the same label replaces the default of that label.
 */
function getTemplates(custom?: GlyphTemplate[]): CompiledTemplate[] {
  const defaults = getDefaultTemplates();
  if (!Array.isArray(custom) || custom.length === 0) return defaults;

  const compiledCustom: CompiledTemplate[] = [];
  const customLabels = new Set<string>();
  for (const template of custom) {
    const entry = compileTemplate(template);
    if (!entry) continue;
    compiledCustom.push(entry);
    customLabels.add(entry.label);
  }
  if (compiledCustom.length === 0) return defaults;
  return compiledCustom.concat(
    defaults.filter((template) => !customLabels.has(template.label)),
  );
}

// ---------------------------------------------------------------------------
// Recognition
// ---------------------------------------------------------------------------

function averageDistance(candidate: Point[], template: Point[]): number {
  const n = Math.min(candidate.length, template.length);
  if (n === 0) return Infinity;
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    sum += Math.hypot(
      candidate[i].x - template[i].x,
      candidate[i].y - template[i].y,
    );
  }
  return sum / n;
}

function bestDistance(candidate: Point[], template: Point[]): number {
  let best = Infinity;
  for (
    let degrees = -ROTATION_RANGE_DEG;
    degrees <= ROTATION_RANGE_DEG;
    degrees += ROTATION_STEP_DEG
  ) {
    const radians = (degrees * Math.PI) / 180;
    const rotated = rotatePoints(candidate, radians);
    const distance = averageDistance(rotated, template);
    if (distance < best) best = distance;
  }
  // The 2-degree sweep visits odd offsets only; compare the unrotated
  // candidate too so a perfect match can score an exact zero.
  const unrotated = averageDistance(candidate, template);
  if (unrotated < best) best = unrotated;
  return best;
}

/** Confidence in [0, 1], strictly decreasing as distance grows. */
function confidenceForDistance(distance: number): number {
  if (!Number.isFinite(distance)) return 0;
  return clamp01(Math.exp(-Math.max(0, distance) / CONFIDENCE_SCALE));
}

/**
 * A stroke that is essentially a dot is a period, not a tiny loop. Without
 * this shortcut, normalization would blow the dot up to a 100x100 box.
 */
function punctuationShortcut(clean: Point[]): GlyphMatch[] | null {
  if (clean.length === 0) return null;
  const bounds = boundsOf(clean);
  const maxDim = Math.max(bounds.width, bounds.height);
  if (!Number.isFinite(maxDim)) return null;
  if (maxDim <= 6) {
    return [{ label: '.', confidence: 0.9, distance: 0 }];
  }
  return null;
}

/**
 * Recognize one stroke as a single glyph. Returns the top three matches sorted
 * by distance (best first). Degenerate input yields an empty list.
 */
export function recognizeGlyph(
  stroke: Stroke,
  templates?: GlyphTemplate[],
): GlyphMatch[] {
  try {
    const raw = sanitizePoints(
      stroke && Array.isArray(stroke.points) ? stroke.points : [],
      MIN_POINT_GAP,
    );
    if (raw.length === 0) return [];

    const shortcut = punctuationShortcut(raw);
    if (shortcut) return shortcut;

    const normalized = normalizeGlyph(raw);
    if (!normalized) return [];

    // Strokes are order-sensitive under $1 normalization. Comparing the
    // reversed trajectory as well makes the recognizer tolerant of students
    // who draw a glyph from the opposite end.
    const reversed = normalizeGlyph(raw.slice().reverse());
    const reversePoints = reversed ? reversed.points : null;

    const compiled = getTemplates(templates);
    if (compiled.length === 0) return [];

    const scored: GlyphMatch[] = [];
    const forwardDistances = compiled.map((template) =>
      bestDistance(normalized.points, template.points),
    );
    const reverseDistances = reversePoints
      ? compiled.map((template) =>
          bestDistance(reversePoints, template.points),
        )
      : null;

    for (let i = 0; i < compiled.length; i += 1) {
      const template = compiled[i];
      let rawDistance = forwardDistances[i];
      let usedReverse = false;
      if (reverseDistances) {
        const reversedDistance = reverseDistances[i];
        if (reversedDistance < rawDistance) {
          rawDistance = reversedDistance;
          usedReverse = true;
        }
      }
      const aspectPenalty =
        ASPECT_WEIGHT *
        (Math.abs(normalized.ax - template.ax) +
          Math.abs(normalized.ay - template.ay));
      // A tiny forward-direction preference breaks ties such as `<` vs `>`,
      // whose reversed gestures are indistinguishable after normalization.
      const distance = rawDistance + aspectPenalty + (usedReverse ? 0.05 : 0);
      scored.push({
        label: template.label,
        confidence: confidenceForDistance(distance),
        distance,
      });
    }

    scored.sort((a, b) => a.distance - b.distance);
    return scored.slice(0, 3);
  } catch {
    return [];
  }
}

/**
 * Recognize a handwriting line. Every stroke is one glyph (pen-up separates
 * characters); labels are joined in stroke order.
 */
export function recognizeHandwriting(
  strokes: Stroke[],
  templates?: GlyphTemplate[],
): GlyphResult {
  try {
    if (!Array.isArray(strokes) || strokes.length === 0) {
      return { text: '', matches: [], confidence: 0 };
    }
    const matches: GlyphMatch[][] = [];
    const labels: string[] = [];
    let confidenceSum = 0;
    let recognized = 0;

    for (const stroke of strokes) {
      const top = recognizeGlyph(stroke, templates);
      matches.push(top);
      if (top.length > 0) {
        labels.push(top[0].label);
        confidenceSum += top[0].confidence;
        recognized += 1;
      }
    }

    return {
      text: labels.join(''),
      matches,
      confidence: recognized > 0 ? confidenceSum / recognized : 0,
    };
  } catch {
    return { text: '', matches: [], confidence: 0 };
  }
}
