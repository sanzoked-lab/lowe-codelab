/**
 * Geometric shape recognition for the SmartBoard.
 *
 * One {@link RecognizedShape} is returned per detected shape. A shape is
 * normally one stroke; a stem stroke plus a small arrowhead stroke may merge
 * into one arrow, and two strokes whose endpoints meet may merge into one
 * closed shape. Results are ordered by the input index of their first stroke.
 *
 * The classifier never throws: invalid, empty, duplicate and non-finite input
 * is filtered out and any unexpected internal error degrades to `[]`.
 */

import type {
  Bounds,
  Point,
  RecognizedShape,
  ShapeKind,
  Stroke,
} from './types';
import {
  angleAt,
  axisDeviationDegrees,
  boundsCorners,
  boundsMidpoints,
  boundsOf,
  centerOf,
  clamp,
  clamp01,
  closedCorners,
  diagonalOf,
  distance,
  ellipseFitStats,
  ellipsePoints,
  maxLineDeviation,
  pathLength,
  polygonArea,
  resample,
  rdp,
  sanitizePoints,
} from './geometry';

const CLOSED_KINDS: ShapeKind[] = ['rectangle', 'ellipse', 'diamond', 'triangle'];

interface ArrowInfo {
  from: Point;
  to: Point;
  quality: number;
}

interface ShapeGroup {
  indices: number[];
  points: Point[];
  arrow?: ArrowInfo;
}

interface ArrowCandidate extends ArrowInfo {
  indices: number[];
}

/** Classify every stroke (and qualifying stroke group) into shapes. */
export function recognizeShapes(strokes: Stroke[]): RecognizedShape[] {
  try {
    return recognizeUnsafe(strokes);
  } catch {
    // Degrade gracefully; classification must never take the app down.
    return [];
  }
}

function recognizeUnsafe(strokes: Stroke[]): RecognizedShape[] {
  if (!Array.isArray(strokes)) return [];

  // ---- 1. Clean input -----------------------------------------------------
  const paths: Point[][] = [];
  for (let i = 0; i < strokes.length; i += 1) {
    const stroke = strokes[i];
    const raw = stroke && Array.isArray(stroke.points) ? stroke.points : [];
    paths.push(sanitizePoints(raw, 0.01));
  }

  // ---- 2. Arrows ----------------------------------------------------------
  const arrowCandidates: ArrowCandidate[] = [];

  // 2a. A single stroke whose final part folds back on the shaft.
  const folded: Array<ArrowInfo | null> = paths.map((pts) => foldedArrow(pts));
  for (let i = 0; i < paths.length; i += 1) {
    const info = folded[i];
    if (info) {
      arrowCandidates.push({
        ...info,
        indices: [i],
      });
    }
  }

  // 2b. A straight stem plus a nearby V-shaped arrowhead stroke.
  for (let i = 0; i < paths.length; i += 1) {
    const stem = paths[i];
    if (!isStraightShaft(stem)) continue;
    const stemStart = stem[0];
    const stemEnd = stem[stem.length - 1];
    for (let j = 0; j < paths.length; j += 1) {
      if (j === i || folded[j]) continue;
      const head = paths[j];
      if (head.length === 0) continue;
      const atEnd = arrowHeadFit(head, stemEnd, pathLength(stem));
      const atStart = arrowHeadFit(head, stemStart, pathLength(stem));
      if (atEnd && (!atStart || atEnd.quality >= atStart.quality)) {
        arrowCandidates.push({
          indices: [i, j].sort((a, b) => a - b),
          from: stemStart,
          to: stemEnd,
          quality: atEnd.quality,
        });
      } else if (atStart) {
        arrowCandidates.push({
          indices: [i, j].sort((a, b) => a - b),
          from: stemEnd,
          to: stemStart,
          quality: atStart.quality,
        });
      }
    }
  }

  // 2c. A straight stem plus two separate short strokes forming the V legs.
  const legCandidates = collectLegs(paths);
  for (let i = 0; i < paths.length; i += 1) {
    const stem = paths[i];
    if (!isStraightShaft(stem)) continue;
    const stemStart = stem[0];
    const stemEnd = stem[stem.length - 1];
    const pair = bestLegPair(legCandidates, i, stemEnd, stemEnd);
    if (pair) {
      arrowCandidates.push({
        indices: [i, pair.a.index, pair.b.index].sort((x, y) => x - y),
        from: stemStart,
        to: stemEnd,
        quality: pair.quality,
      });
    } else {
      const pairAtStart = bestLegPair(legCandidates, i, stemStart, stemStart);
      if (pairAtStart) {
        arrowCandidates.push({
          indices: [i, pairAtStart.a.index, pairAtStart.b.index].sort(
            (x, y) => x - y,
          ),
          from: stemEnd,
          to: stemStart,
          quality: pairAtStart.quality,
        });
      }
    }
  }

  // Greedy assignment: best arrows win, each stroke is consumed once.
  arrowCandidates.sort((a, b) => {
    if (b.quality !== a.quality) return b.quality - a.quality;
    return a.indices[0] - b.indices[0] || a.indices.length - b.indices.length;
  });

  const consumed = new Set<number>();
  const arrowGroups = new Map<number, ShapeGroup>();
  for (const candidate of arrowCandidates) {
    if (candidate.quality < 0.33) continue;
    if (candidate.indices.some((idx) => consumed.has(idx))) continue;
    for (const idx of candidate.indices) consumed.add(idx);
    const points = candidate.indices
      .slice()
      .sort((a, b) => a - b)
      .flatMap((idx) => paths[idx]);
    arrowGroups.set(candidate.indices[0], {
      indices: candidate.indices.slice().sort((a, b) => a - b),
      points,
      arrow: {
        from: candidate.from,
        to: candidate.to,
        quality: candidate.quality,
      },
    });
  }

  // ---- 3. Closed shapes drawn with two strokes ---------------------------
  const groups: ShapeGroup[] = [];
  for (let i = 0; i < paths.length; i += 1) {
    if (consumed.has(i)) continue;
    groups.push({ indices: [i], points: paths[i] });
  }
  for (const group of arrowGroups.values()) groups.push(group);

  const mergedInto = new Set<number>(); // group indices absorbed by a merge
  for (let a = 0; a < groups.length; a += 1) {
    if (mergedInto.has(a)) continue;
    const ga = groups[a];
    if (ga.arrow || ga.indices.length !== 1) continue;
    if (!ga.points.length) continue;
    for (let b = a + 1; b < groups.length; b += 1) {
      if (mergedInto.has(b)) continue;
      const gb = groups[b];
      if (gb.arrow || gb.indices.length !== 1) continue;
      if (!gb.points.length) continue;
      const joined = tryClosedJoin(ga.points, gb.points);
      if (!joined) continue;
      const probe = classifyShape(joined);
      if (!CLOSED_KINDS.includes(probe.kind) || probe.confidence < 0.5) {
        continue;
      }
      ga.points = joined;
      ga.indices = ga.indices.concat(gb.indices).sort((x, y) => x - y);
      mergedInto.add(b);
    }
  }

  // ---- 4. Classify groups, in input order --------------------------------
  const active = groups.filter((_, index) => !mergedInto.has(index));
  active.sort((x, y) => x.indices[0] - y.indices[0]);

  const shapes: RecognizedShape[] = [];
  for (const group of active) {
    if (group.points.length === 0) continue;
    if (group.arrow) {
      shapes.push(makeArrow(group));
    } else {
      shapes.push(classifyShape(group.points));
    }
  }
  return shapes;
}

// ---------------------------------------------------------------------------
// Shape classification
// ---------------------------------------------------------------------------

function classifyShape(points: Point[]): RecognizedShape {
  const clean = sanitizePoints(points, 0.01);
  if (clean.length === 0) return makeFreeform(clean);
  if (clean.length < 2) return makeFreeform(clean);

  const bounds = boundsOf(clean);
  const diag = diagonalOf(bounds);
  const center = centerOf(clean);
  const length = pathLength(clean);

  // Tiny strokes are never meaningful shapes.
  if (diag < 8 || length < 8) {
    return makeFreeform(clean, 0.12);
  }

  const start = clean[0];
  const end = clean[clean.length - 1];
  const gap = distance(start, end);
  const closeTol = Math.max(7, Math.min(30, 0.13 * diag));
  const area = areaOf(clean);
  const closed =
    clean.length >= 3 &&
    gap <= closeTol &&
    length >= 1.75 * diag &&
    area >= 0.15;

  if (closed) {
    const result = classifyClosed(clean, bounds, diag, area);
    if (result) return result;

    // A closed path that fits nothing is still a scribble.
    return makeFreeform(clean, 0.35);
  }

  // Open shapes: lines first (arrows were handled before classification).
  const deviation = maxLineDeviation(clean, start, end);
  const deviationRatio = length > 1e-9 ? deviation / length : 1;
  const chordRatio = length > 1e-9 ? distance(start, end) / length : 0;
  if (deviationRatio < 0.1 && chordRatio >= 0.7 && length >= 12) {
    return makeLine(start, end, deviationRatio);
  }

  return makeFreeform(clean);
}

function classifyClosed(
  points: Point[],
  bounds: Bounds,
  diag: number,
  area: number,
): RecognizedShape | null {
  const dense = resample(points, 128);
  let epsilon = Math.max(5, 0.055 * diag);
  let corners = closedCorners(dense, epsilon);
  // A jittery polygon can gain one spurious vertex; simplify a little harder
  // while the corner count is still plausibly polygon-sized.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (corners.length <= 4 || corners.length > 6) break;
    epsilon *= 1.45;
    corners = closedCorners(dense, epsilon);
  }

  if (corners.length === 3) {
    const confidence = clamp(
      0.7 + 0.25 * clamp01(area / 0.5),
      0.7,
      0.95,
    );
    return makeClosedShape('triangle', corners, bounds, confidence);
  }

  if (corners.length === 4) {
    const rectScore = rectangleScore(corners, bounds, diag);
    const diamondFit = diamondScore(corners, bounds, diag);
    const square = polygonArea(corners) / Math.max(1e-9, bounds.width * bounds.height);
    // Keep a sanity check on enclosed area so doubled-back lines do not read
    // as rectangles.
    if (
      rectScore.fit >= 0.62 &&
      square >= 0.55 &&
      (rectScore.axisFraction >= 0.75 || rectScore.cornerScore >= 0.7)
    ) {
      return makeClosedShape(
        'rectangle',
        boundsCorners(bounds),
        bounds,
        clamp(0.55 + 0.44 * rectScore.fit, 0.55, 0.99),
      );
    }
    if (diamondFit.midScore >= 0.68 && square >= 0.3) {
      return makeClosedShape(
        'diamond',
        boundsMidpoints(bounds),
        bounds,
        clamp(0.55 + 0.44 * diamondFit.midScore, 0.55, 0.99),
      );
    }
    // Fall through: a smooth 4-cornered blob may still be an ellipse.
  }

  const fit = ellipseFitStats(points, 0.2);
  const ellipseLike =
    fit.inlierFraction >= 0.9 &&
    fit.cv <= 0.08 &&
    area >= 0.4;

  if (ellipseLike) {
    const radialQ = clamp01(1 - fit.cv / 0.08);
    const confidence = clamp(
      0.55 + 0.44 * clamp01(0.5 * fit.inlierFraction + 0.5 * radialQ),
      0.55,
      0.99,
    );
    return makeClosedShape(
      'ellipse',
      ellipsePoints(bounds, 32),
      bounds,
      confidence,
    );
  }

  return null;
}

function rectangleScore(
  corners: Point[],
  bounds: Bounds,
  diag: number,
): { fit: number; axisFraction: number; cornerScore: number } {
  let axisSum = 0;
  let axisWithin = 0;
  let cornerSum = 0;
  let angleSum = 0;
  for (let i = 0; i < corners.length; i += 1) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    const dev = axisDeviationDegrees(a, b);
    axisSum += clamp01(1 - Math.max(0, dev - 15) / 25);
    if (dev <= 15) axisWithin += 1;
    const cornerDist = minToPoints(a, boundsCorners(bounds));
    cornerSum += clamp01(1 - cornerDist / (0.22 * diag));
    angleSum += clamp01(1 - Math.abs(angleAt(a, b, corners[(i + 2) % 4]) - 90) / 40);
  }
  const n = corners.length;
  const axisScore = axisSum / n;
  const cornerScore = cornerSum / n;
  const angleScore = angleSum / n;
  return {
    fit: 0.4 * axisScore + 0.35 * cornerScore + 0.25 * angleScore,
    axisFraction: axisWithin / n,
    cornerScore,
  };
}

function diamondScore(
  corners: Point[],
  bounds: Bounds,
  diag: number,
): { midScore: number } {
  let sum = 0;
  for (const corner of corners) {
    const d = minToPoints(corner, boundsMidpoints(bounds));
    sum += clamp01(1 - d / (0.22 * diag));
  }
  return { midScore: sum / corners.length };
}

// ---------------------------------------------------------------------------
// Arrow detection
// ---------------------------------------------------------------------------

function isStraightShaft(points: Point[]): boolean {
  if (points.length < 2) return false;
  const length = pathLength(points);
  if (length < 24) return false;
  const start = points[0];
  const end = points[points.length - 1];
  const deviation = maxLineDeviation(points, start, end);
  return deviation / length < 0.12;
}

function foldedArrow(points: Point[]): ArrowInfo | null {
  if (points.length < 4) return null;
  const samples = resample(points, 64);
  const total = pathLength(samples);
  if (total < 32) return null;

  const shaftStart = samples[0];
  // The tip of a folded arrow is the point farthest from the start: the pen
  // turns around there and retraces / draws the head back towards the tail.
  let tipIndex = -1;
  let tipDistance = -1;
  for (let i = 0; i < samples.length; i += 1) {
    const d = distance(shaftStart, samples[i]);
    if (d > tipDistance) {
      tipDistance = d;
      tipIndex = i;
    }
  }
  if (tipIndex < Math.floor(samples.length * 0.5)) return null;
  if (tipIndex >= samples.length - 2) return null;

  const tip = samples[tipIndex];
  const tailStart = tip;
  const tailEnd = samples[samples.length - 1];
  const shaftLen = pathLength(samples.slice(0, tipIndex + 1));
  const tailLen = distance(tailStart, tailEnd);
  if (shaftLen < 20 || tailLen < 6) return null;
  if (tailLen > Math.min(42, shaftLen * 0.32)) return null;

  const shaftDir = normalizeVector(shaftStart, tip);
  const tailDir = normalizeVector(tailStart, tailEnd);
  if (!shaftDir || !tailDir) return null;
  const foldDeg =
    (Math.acos(clamp(shaftDir.x * tailDir.x + shaftDir.y * tailDir.y, -1, 1)) *
      180) /
    Math.PI;
  if (foldDeg < 112) return null;

  // Reject shapes where the "shaft" itself is not straight.
  const shaftDev = maxLineDeviation(samples.slice(0, tipIndex + 1), shaftStart, tip);
  if (shaftDev / Math.max(shaftLen, 1e-9) > 0.14) return null;

  const foldQ = clamp01((foldDeg - 100) / 70);
  const sizeQ = clamp01(tailLen / 24);
  return {
    from: { x: shaftStart.x, y: shaftStart.y },
    to: { x: tip.x, y: tip.y },
    quality: clamp01(0.55 * foldQ + 0.45 * sizeQ),
  };
}

function arrowHeadFit(
  head: Point[],
  tip: Point,
  shaftLength: number,
): { quality: number } | null {
  if (head.length < 3) return null;
  const headLength = pathLength(head);
  if (headLength < 10 || headLength > Math.min(80, Math.max(28, shaftLength * 0.6))) {
    return null;
  }
  const headBounds = boundsOf(head);
  const headDiag = diagonalOf(headBounds);
  const simplified = rdp(head, Math.max(1.2, 0.02 * headDiag));
  if (simplified.length < 3 || simplified.length > 6) return null;

  let best: { quality: number } | null = null;
  for (let k = 1; k < simplified.length - 1; k += 1) {
    const vertex = simplified[k];
    const armA = distance(vertex, simplified[k - 1]);
    const armB = distance(vertex, simplified[k + 1]);
    if (armA < 5 || armB < 5 || armA > 42 || armB > 42) continue;
    const angle = angleAt(simplified[k - 1], vertex, simplified[k + 1]);
    if (angle < 20 || angle > 70) continue;
    const tipDist = distance(vertex, tip);
    if (tipDist > 30) continue;

    const angleQ = clamp01(1 - Math.abs(angle - 45) / 25);
    const symmetryQ = clamp01(1 - Math.abs(armA - armB) / Math.max(armA, armB));
    const proximityQ = clamp01(1 - tipDist / 30);
    const quality = clamp01(
      0.45 * angleQ + 0.3 * symmetryQ + 0.25 * proximityQ,
    );
    if (!best || quality > best.quality) best = { quality };
  }
  return best;
}

interface Leg {
  index: number;
  tipEnd: Point;
  outer: Point;
  vector: Point;
  length: number;
}

function collectLegs(paths: Point[][]): Leg[] {
  const legs: Leg[] = [];
  for (let i = 0; i < paths.length; i += 1) {
    const pts = paths[i];
    if (pts.length < 2) continue;
    const length = pathLength(pts);
    if (length < 6 || length > 60) continue;
    const simplified = rdp(pts, Math.max(1.2, 0.02 * diagonalOf(boundsOf(pts))));
    if (simplified.length > 2) continue; // must be one straight leg
    const a = pts[0];
    const b = pts[pts.length - 1];
    legs.push({
      index: i,
      tipEnd: a,
      outer: b,
      vector: normalizeVector(a, b) ?? { x: 0, y: 0 },
      length,
    });
    // A leg may be drawn in either direction; also expose the mirrored entry.
    legs.push({
      index: i,
      tipEnd: b,
      outer: a,
      vector: normalizeVector(b, a) ?? { x: 0, y: 0 },
      length,
    });
  }
  return legs;
}

function bestLegPair(
  legs: Leg[],
  stemIndex: number,
  tip: Point,
  _anchor: Point,
): { a: Leg; b: Leg; quality: number } | null {
  let best: { a: Leg; b: Leg; quality: number } | null = null;
  for (let x = 0; x < legs.length; x += 1) {
    const a = legs[x];
    if (a.index === stemIndex) continue;
    if (distance(a.tipEnd, tip) > 28) continue;
    for (let y = x + 1; y < legs.length; y += 1) {
      const b = legs[y];
      if (b.index === stemIndex || b.index === a.index) continue;
      if (distance(b.tipEnd, tip) > 28) continue;
      const angle =
        (Math.acos(clamp(a.vector.x * b.vector.x + a.vector.y * b.vector.y, -1, 1)) *
          180) /
        Math.PI;
      if (angle < 20 || angle > 70) continue;
      if (a.length < 6 || b.length < 6) continue;
      const angleQ = clamp01(1 - Math.abs(angle - 45) / 25);
      const symmetryQ = clamp01(1 - Math.abs(a.length - b.length) / Math.max(a.length, b.length));
      const proximityQ = clamp01(
        1 - (distance(a.tipEnd, tip) + distance(b.tipEnd, tip)) / 56,
      );
      const quality = clamp01(0.5 * angleQ + 0.25 * symmetryQ + 0.25 * proximityQ);
      if (!best || quality > best.quality) best = { a, b, quality };
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Multi-stroke closed shapes
// ---------------------------------------------------------------------------

function tryClosedJoin(a: Point[], b: Point[]): Point[] | null {
  if (a.length === 0 || b.length === 0) return null;
  const aStart = a[0];
  const aEnd = a[a.length - 1];
  const bStart = b[0];
  const bEnd = b[b.length - 1];

  // Both strokes must not already be closed on their own.
  if (isSelfClosed(a) || isSelfClosed(b)) return null;

  const joinedBounds = boundsOf(a.concat(b));
  const tol = Math.max(7, Math.min(30, 0.12 * diagonalOf(joinedBounds)));

  const options: Array<{ gapA: number; gapB: number; points: Point[] }> = [
    {
      gapA: distance(aEnd, bStart),
      gapB: distance(aStart, bEnd),
      points: a.concat(b),
    },
    {
      gapA: distance(aEnd, bEnd),
      gapB: distance(aStart, bStart),
      points: a.concat(b.slice().reverse()),
    },
    {
      gapA: distance(aStart, bStart),
      gapB: distance(aEnd, bEnd),
      points: a.slice().reverse().concat(b),
    },
    {
      gapA: distance(aStart, bEnd),
      gapB: distance(aEnd, bStart),
      points: a.slice().reverse().concat(b.slice().reverse()),
    },
  ];
  for (const option of options) {
    if (option.gapA <= tol && option.gapB <= tol) return option.points;
  }
  return null;
}

function isSelfClosed(points: Point[]): boolean {
  if (points.length < 3) return false;
  const diag = diagonalOf(boundsOf(points));
  const tol = Math.max(6, Math.min(24, 0.1 * diag));
  return distance(points[0], points[points.length - 1]) <= tol;
}

// ---------------------------------------------------------------------------
// Snapping / construction
// ---------------------------------------------------------------------------

function makeLine(from: Point, to: Point, deviationRatio: number): RecognizedShape {
  const bounds = boundsOf([from, to]);
  const confidence = clamp(
    0.75 + 0.24 * clamp01(1 - deviationRatio / 0.1),
    0.75,
    0.99,
  );
  return {
    kind: 'line',
    confidence,
    bounds,
    points: [{ x: from.x, y: from.y }, { x: to.x, y: to.y }],
    center: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
    from: { x: from.x, y: from.y },
    to: { x: to.x, y: to.y },
  };
}

function makeArrow(group: ShapeGroup): RecognizedShape {
  const info = group.arrow as ArrowInfo;
  const bounds = boundsOf(group.points.length > 0 ? group.points : [info.from, info.to]);
  return {
    kind: 'arrow',
    confidence: clamp(0.6 + 0.35 * clamp01(info.quality), 0.6, 0.95),
    bounds,
    points: [{ x: info.from.x, y: info.from.y }, { x: info.to.x, y: info.to.y }],
    center: {
      x: (info.from.x + info.to.x) / 2,
      y: (info.from.y + info.to.y) / 2,
    },
    from: { x: info.from.x, y: info.from.y },
    to: { x: info.to.x, y: info.to.y },
  };
}

function makeClosedShape(
  kind: ShapeKind,
  snapped: Point[],
  bounds: Bounds,
  confidence: number,
): RecognizedShape {
  const points = snapped.map((p) => ({ x: p.x, y: p.y }));
  const center = centerOf(points);
  return {
    kind,
    confidence: clamp(confidence, 0.4, 0.99),
    bounds,
    points,
    center,
    from: points.length > 0 ? { ...points[0] } : { x: center.x, y: center.y },
    to:
      points.length > 0
        ? { ...points[points.length - 1] }
        : { x: center.x, y: center.y },
  };
}

function makeFreeform(points: Point[], confidence = 0.35): RecognizedShape {
  const clean = sanitizePoints(points, 0.01);
  const bounds = boundsOf(clean);
  const center = centerOf(clean);
  const simplified =
    clean.length > 2
      ? rdp(clean, Math.max(1, 0.01 * diagonalOf(bounds))).slice(0, 128)
      : clean.slice();
  const from = clean.length > 0 ? { ...clean[0] } : { ...center };
  const to = clean.length > 0 ? { ...clean[clean.length - 1] } : { ...center };
  return {
    kind: 'freeform',
    confidence: clamp(confidence, 0.05, 0.45),
    bounds,
    points: simplified.map((p) => ({ x: p.x, y: p.y })),
    center,
    from,
    to,
  };
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function areaOf(points: Point[]): number {
  const bounds = boundsOf(points);
  const box = bounds.width * bounds.height;
  if (box <= 1e-9) return 0;
  return clamp01(polygonArea(points) / box);
}

function minToPoints(p: Point, targets: Point[]): number {
  let best = Infinity;
  for (const target of targets) {
    const d = distance(p, target);
    if (d < best) best = d;
  }
  return best;
}

function normalizeVector(from: Point, to: Point): Point | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len <= 1e-9) return null;
  return { x: dx / len, y: dy / len };
}
