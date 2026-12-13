/**
 * Low-level geometry helpers shared by the shape and glyph recognizers.
 *
 * Everything here is pure, deterministic and defensive: non-finite input is
 * dropped rather than propagated, empty paths return safe values, and no
 * helper throws for degenerate input.
 */

import type { Bounds, Point } from './types';

export const TAU = Math.PI * 2;

/** Clamp `v` into the inclusive range [lo, hi]. */
export function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

/** Clamp `v` into [0, 1]. */
export function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

/** True for finite, non-null points. */
export function isFinitePoint(p: unknown): p is Point {
  if (!p || typeof p !== 'object') return false;
  const point = p as Point;
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

/** Euclidean distance between two points. */
export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Squared Euclidean distance between two points. */
export function distSq(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/**
 * Copy finite points, collapsing exact/near-exact duplicates.
 * A `minGap` above zero also removes points that are closer than that gap,
 * which keeps resampling stable for jittery input.
 */
export function sanitizePoints(
  points: Point[] | null | undefined,
  minGap = 1e-6,
): Point[] {
  if (!Array.isArray(points)) return [];
  const out: Point[] = [];
  for (const p of points) {
    if (!isFinitePoint(p)) continue;
    const prev = out.length > 0 ? out[out.length - 1] : null;
    if (prev && distSq(prev, p) <= minGap * minGap) {
      // Keep a timestamp if the new sample has one and the old did not.
      if (p.t !== undefined && prev.t === undefined) prev.t = p.t;
      continue;
    }
    out.push(p.t !== undefined ? { x: p.x, y: p.y, t: p.t } : { x: p.x, y: p.y });
  }
  return out;
}

/** Total polyline length, ignoring zero-length segments. */
export function pathLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += distance(points[i - 1], points[i]);
  }
  return total;
}

/** Axis-aligned bounds of a point set. Empty input yields a 0x0 box at origin. */
export function boundsOf(points: Point[]): Bounds {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Center of a point set's bounds (also works for empty input). */
export function centerOf(points: Point[]): Point {
  const b = boundsOf(points);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Arithmetic mean of a point set (falls back to origin). */
export function centroidOf(points: Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.x;
    sy += p.y;
  }
  return { x: sx / points.length, y: sy / points.length };
}

/** Bounds diagonal length (0 for empty input). */
export function diagonalOf(bounds: Bounds): number {
  return Math.hypot(bounds.width, bounds.height);
}

/** Perpendicular distance from `p` to the infinite line through a -> b. */
export function pointLineDistance(p: Point, a: Point, b: Point): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len = Math.hypot(abx, aby);
  if (len <= 1e-9) return distance(p, a);
  return Math.abs(abx * (a.y - p.y) - (a.x - p.x) * aby) / len;
}

/** Distance from `p` to the segment a -> b. */
export function pointSegmentDistance(p: Point, a: Point, b: Point): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-12) return distance(p, a);
  const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq, 0, 1);
  return Math.hypot(p.x - (a.x + t * abx), p.y - (a.y + t * aby));
}

/**
 * Largest perpendicular deviation of a polyline from the chord a -> b.
 * Distances use the infinite line so a bowed line is measured fairly.
 */
export function maxLineDeviation(points: Point[], a: Point, b: Point): number {
  let max = 0;
  for (const p of points) {
    const d = pointLineDistance(p, a, b);
    if (d > max) max = d;
  }
  return max;
}

/** Signed area enclosed by a polyline (shoelace formula). */
export function signedArea(points: Point[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

/** Absolute enclosed area of a polyline. */
export function polygonArea(points: Point[]): number {
  return Math.abs(signedArea(points));
}

/** Enclosed area as a fraction of the bounding-box area (0 when degenerate). */
export function areaRatio(points: Point[]): number {
  const b = boundsOf(points);
  const box = b.width * b.height;
  if (box <= 1e-9) return 0;
  return clamp01(polygonArea(points) / box);
}

/**
 * Resample a polyline to exactly `count` evenly spaced (by arc length) points.
 * The first and last points are preserved. Degenerate input yields copies of
 * the available endpoint so downstream code never receives an empty path.
 */
export function resample(points: Point[], count: number): Point[] {
  const n = Math.max(2, Math.floor(count));
  if (points.length === 0) return [];
  if (points.length === 1) {
    return Array.from({ length: n }, () => ({
      x: points[0].x,
      y: points[0].y,
    }));
  }
  const total = pathLength(points);
  if (total <= 1e-9) {
    const last = points[points.length - 1];
    return Array.from({ length: n }, () => ({ x: last.x, y: last.y }));
  }
  const interval = total / (n - 1);
  const out: Point[] = [{ x: points[0].x, y: points[0].y }];
  let accumulated = 0;
  let prev = points[0];
  let index = 1;
  while (index < points.length && out.length < n) {
    const curr = points[index];
    const seg = distance(prev, curr);
    if (seg <= 1e-12) {
      index += 1;
      continue;
    }
    if (accumulated + seg >= interval) {
      const t = (interval - accumulated) / seg;
      const nx = prev.x + t * (curr.x - prev.x);
      const ny = prev.y + t * (curr.y - prev.y);
      out.push({ x: nx, y: ny });
      prev = { x: nx, y: ny };
      accumulated = 0;
      if (distance(prev, curr) <= 1e-12) {
        prev = curr;
        index += 1;
      }
    } else {
      accumulated += seg;
      prev = curr;
      index += 1;
    }
  }
  // Guard against float drift: pad with the final point.
  while (out.length < n) {
    const last = points[points.length - 1];
    out.push({ x: last.x, y: last.y });
  }
  return out.slice(0, n);
}

/**
 * Ramer-Douglas-Peucker simplification. Iterative so long strokes cannot blow
 * the call stack.
 */
export function rdp(points: Point[], epsilon: number): Point[] {
  if (points.length <= 2 || epsilon <= 0) return points.slice();
  const eps = Math.max(epsilon, 1e-9);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop() as [number, number];
    if (end <= start + 1) continue;
    let farthest = -1;
    let maxDist = -1;
    for (let i = start + 1; i < end; i += 1) {
      const d = pointSegmentDistance(
        points[i],
        points[start],
        points[end],
      );
      if (d > maxDist) {
        maxDist = d;
        farthest = i;
      }
    }
    if (farthest > 0 && maxDist > eps) {
      keep[farthest] = 1;
      stack.push([start, farthest], [farthest, end]);
    }
  }
  const out: Point[] = [];
  for (let i = 0; i < points.length; i += 1) {
    if (keep[i]) out.push(points[i]);
  }
  return out;
}

/**
 * Interior angle at `b` for the corner a -> b -> c, in degrees [0, 180].
 */
export function angleAt(a: Point, b: Point, c: Point): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 <= 1e-9 || m2 <= 1e-9) return 0;
  const cos = clamp((v1x * v2x + v1y * v2y) / (m1 * m2), -1, 1);
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * Cyclic corner extraction for a closed path.
 *
 * The path is resampled, started at its point farthest from the centroid (so
 * polygon corners are not split by an arbitrary start), simplified and then
 * cleaned of nearly-collinear vertices. The returned points are the dominant
 * corners in path order.
 */
export function closedCorners(points: Point[], epsilon: number): Point[] {
  if (points.length < 3) return points.slice();
  let pts = points.slice();
  if (distance(pts[0], pts[pts.length - 1]) <= 1e-6) pts.pop();
  if (pts.length < 3) return pts;

  // Start at the point farthest from the centroid.
  const c = centroidOf(pts);
  let farIndex = 0;
  let farDist = -1;
  for (let i = 0; i < pts.length; i += 1) {
    const d = distSq(pts[i], c);
    if (d > farDist) {
      farDist = d;
      farIndex = i;
    }
  }
  const rotated = pts.slice(farIndex).concat(pts.slice(0, farIndex));
  const cyclic = rotated.concat([rotated[0]]);
  const simplified = rdp(cyclic, epsilon);
  simplified.pop(); // drop the duplicated closing vertex
  if (simplified.length <= 3) return simplified;

  // Remove nearly-straight vertices in a cycle.
  let corners = simplified;
  for (let guard = 0; guard < 16 && corners.length > 3; guard += 1) {
    let weakest = -1;
    let weakestAngle = 180;
    for (let i = 0; i < corners.length; i += 1) {
      const prev = corners[(i - 1 + corners.length) % corners.length];
      const next = corners[(i + 1) % corners.length];
      const angle = angleAt(prev, corners[i], next);
      if (angle > weakestAngle) {
        weakestAngle = angle;
        weakest = i;
      }
    }
    if (weakest >= 0 && weakestAngle > 168) {
      corners = corners.slice(0, weakest).concat(corners.slice(weakest + 1));
    } else {
      break;
    }
  }
  return corners;
}

/** Signed compass angle of the vector a -> b, in degrees [0, 360). */
export function directionDegrees(a: Point, b: Point): number {
  const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/** Two-legged angle (0-180) between directions a->b and a->c. */
export function angleBetweenVectors(
  a: Point,
  b: Point,
  c: Point,
): number {
  const v1x = b.x - a.x;
  const v1y = b.y - a.y;
  const v2x = c.x - a.x;
  const v2y = c.y - a.y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 <= 1e-9 || m2 <= 1e-9) return 0;
  const cos = clamp((v1x * v2x + v1y * v2y) / (m1 * m2), -1, 1);
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Angle (0-90) between a segment direction and the nearest axis. */
export function axisDeviationDegrees(a: Point, b: Point): number {
  let deg = directionDegrees(a, b) % 90;
  if (deg > 45) deg = 90 - deg;
  return deg;
}

/** Rotate points around `origin` by `radians` (returns new points). */
export function rotatePoints(
  points: Point[],
  radians: number,
  origin: Point = { x: 0, y: 0 },
): Point[] {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return points.map((p) => {
    const dx = p.x - origin.x;
    const dy = p.y - origin.y;
    return {
      x: origin.x + dx * cos - dy * sin,
      y: origin.y + dx * sin + dy * cos,
    };
  });
}

/**
 * Per-step turning magnitudes of a sampled path, in degrees.
 * Useful for telling smooth curves from hard-cornered polygons.
 */
export function turningStats(points: Point[]): {
  maxTurn: number;
  meanTurn: number;
} {
  if (points.length < 3) return { maxTurn: 0, meanTurn: 0 };
  let maxTurn = 0;
  let sum = 0;
  let count = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const turn = 180 - angleAt(points[i - 1], points[i], points[i + 1]);
    const abs = Math.abs(turn);
    if (abs > maxTurn) maxTurn = abs;
    sum += abs;
    count += 1;
  }
  return {
    maxTurn,
    meanTurn: count > 0 ? sum / count : 0,
  };
}

/**
 * Radial statistics against the bounding-box ellipse.
 *
 * `cv` is the coefficient of variation of normalized radii and
 * `inlierFraction` is the share of samples within `tolerance` of the ellipse.
 * Perfect ellipses score cv ~ 0 and inlierFraction ~ 1; boxes and diamonds do
 * not, because their corners pull the radius to sqrt(2).
 */
export function radialStats(
  points: Point[],
  bounds: Bounds,
  tolerance = 0.22,
): { cv: number; inlierFraction: number; meanRadius: number } {
  if (points.length === 0) return { cv: 1, inlierFraction: 0, meanRadius: 0 };
  const rx = Math.max(bounds.width / 2, 1e-6);
  const ry = Math.max(bounds.height / 2, 1e-6);
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  let sum = 0;
  let sumSq = 0;
  let inliers = 0;
  for (const p of points) {
    const r = Math.hypot((p.x - cx) / rx, (p.y - cy) / ry);
    sum += r;
    sumSq += r * r;
    if (Math.abs(r - 1) <= tolerance) inliers += 1;
  }
  const n = points.length;
  const mean = sum / n;
  const variance = Math.max(0, sumSq / n - mean * mean);
  const sd = Math.sqrt(variance);
  return {
    cv: mean > 1e-9 ? sd / mean : 1,
    inlierFraction: inliers / n,
    meanRadius: mean,
  };
}

/** Distance to the closest of a set of target points (Infinity if empty). */
export function minDistanceToPoints(p: Point, targets: Point[]): number {
  let best = Infinity;
  for (const t of targets) {
    const d = distance(p, t);
    if (d < best) best = d;
  }
  return best;
}

/** The four bounding-box corners, in clockwise order. */
export function boundsCorners(b: Bounds): Point[] {
  return [
    { x: b.x, y: b.y },
    { x: b.x + b.width, y: b.y },
    { x: b.x + b.width, y: b.y + b.height },
    { x: b.x, y: b.y + b.height },
  ];
}

/** The four bounding-box edge midpoints, in clockwise order. */
export function boundsMidpoints(b: Bounds): Point[] {
  return [
    { x: b.x + b.width / 2, y: b.y },
    { x: b.x + b.width, y: b.y + b.height / 2 },
    { x: b.x + b.width / 2, y: b.y + b.height },
    { x: b.x, y: b.y + b.height / 2 },
  ];
}

/** A 32-point ellipse inscribed in `bounds`. */
export function ellipsePoints(b: Bounds, count = 32): Point[] {
  const n = Math.max(8, Math.floor(count));
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const rx = b.width / 2;
  const ry = b.height / 2;
  const out: Point[] = [];
  for (let i = 0; i < n; i += 1) {
    const t = (i / n) * TAU;
    out.push({ x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) });
  }
  return out;
}

/**
 * Fit an oriented ellipse to a point set and describe the residual.
 *
 * The center is the centroid, the orientation comes from the second moments,
 * and the two radii are solved by least squares for the ellipse equation
 * `p*u^2 + q*v^2 = 1` in the rotated frame. Points on a true ellipse therefore
 * have `r = sqrt(p*u^2 + q*v^2) ~ 1`, even for a rotated or elongated ellipse
 * and even though resampled points are uniform by arc length rather than angle.
 * Polygons and scribbles leave a much wider radial spread.
 */
export function ellipseFitStats(
  points: Point[],
  tolerance = 0.2,
): {
  cv: number;
  inlierFraction: number;
  meanRadius: number;
  axisRatio: number;
} {
  const n = points.length;
  if (n < 5) {
    return { cv: 1, inlierFraction: 0, meanRadius: 0, axisRatio: 0 };
  }
  const center = centroidOf(points);
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of points) {
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  sxx /= n;
  sxy /= n;
  syy /= n;

  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);

  // Normal equations for p, q in  p*u^2 + q*v^2 = 1.
  let su4 = 0;
  let sv4 = 0;
  let su2v2 = 0;
  let su2 = 0;
  let sv2 = 0;
  for (const p of points) {
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    const u = dx * cos + dy * sin;
    const v = -dx * sin + dy * cos;
    const u2 = u * u;
    const v2 = v * v;
    su4 += u2 * u2;
    sv4 += v2 * v2;
    su2v2 += u2 * v2;
    su2 += u2;
    sv2 += v2;
  }
  const det = su4 * sv4 - su2v2 * su2v2;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-9) {
    return { cv: 1, inlierFraction: 0, meanRadius: 0, axisRatio: 0 };
  }
  const pC = (su2 * sv4 - sv2 * su2v2) / det;
  const qC = (sv2 * su4 - su2 * su2v2) / det;
  if (!(pC > 0) || !(qC > 0)) {
    return { cv: 1, inlierFraction: 0, meanRadius: 0, axisRatio: 0 };
  }

  let sum = 0;
  let sumSq = 0;
  let inliers = 0;
  for (const point of points) {
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    const u = dx * cos + dy * sin;
    const v = -dx * sin + dy * cos;
    const r = Math.sqrt(pC * u * u + qC * v * v);
    sum += r;
    sumSq += r * r;
    if (Math.abs(r - 1) <= tolerance) inliers += 1;
  }
  const mean = sum / n;
  const variance = Math.max(0, sumSq / n - mean * mean);
  const sd = Math.sqrt(variance);
  const a = Math.sqrt(1 / pC);
  const b = Math.sqrt(1 / qC);
  return {
    cv: mean > 1e-9 ? sd / mean : 1,
    inlierFraction: inliers / n,
    meanRadius: mean,
    axisRatio: Math.max(a, b) / Math.max(1e-9, Math.min(a, b)),
  };
}


/** Join two point paths end-to-end using the closest pair of endpoints. */
export function joinPaths(a: Point[], b: Point[]): Point[] {
  if (a.length === 0) return b.slice();
  if (b.length === 0) return a.slice();
  const options: Array<{ gap: number; points: Point[] }> = [];
  const aStart = a[0];
  const aEnd = a[a.length - 1];
  const bStart = b[0];
  const bEnd = b[b.length - 1];
  const add = (gap: number, joined: Point[]) => options.push({ gap, points: joined });
  add(distance(aEnd, bStart), a.concat(b));
  add(distance(aEnd, bEnd), a.concat(b.slice().reverse()));
  add(distance(aStart, bStart), a.slice().reverse().concat(b));
  add(distance(aStart, bEnd), a.slice().reverse().concat(b.slice().reverse()));
  options.sort((x, y) => x.gap - y.gap);
  return options[0].points;
}
