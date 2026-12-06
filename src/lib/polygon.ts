export type XY = { x: number; y: number };

export function samePoint(a: XY, b: XY, eps = 0.001): boolean {
  return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps;
}

export function stripClosing<T extends XY>(points: T[], eps = 0.001): { points: T[]; closed: boolean } {
  if (points.length >= 2 && samePoint(points[0], points[points.length - 1], eps)) {
    return { points: points.slice(0, -1), closed: true };
  }
  return { points: points.slice(), closed: false };
}

export function signedArea(points: XY[]): number {
  const { points: open } = stripClosing(points);
  let sum = 0;
  for (let i = 0; i < open.length; i += 1) {
    const j = (i + 1) % open.length;
    sum += open[i].x * open[j].y - open[j].x * open[i].y;
  }
  return sum / 2;
}

export function ringArea(points: XY[]): number {
  return Math.abs(signedArea(points));
}

/** 1-based index pairs of repeated vertices, ignoring a single closing repeat. */
export function duplicateVertices(points: XY[], eps = 0.001): [number, number][] {
  const { points: open } = stripClosing(points, eps);
  const pairs: [number, number][] = [];
  for (let i = 0; i < open.length; i += 1) {
    for (let j = i + 1; j < open.length; j += 1) {
      if (samePoint(open[i], open[j], eps)) pairs.push([i + 1, j + 1]);
    }
  }
  return pairs;
}

function orient(a: XY, b: XY, c: XY): number {
  const value = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  if (Math.abs(value) <= 1e-7) return 0;
  return value > 0 ? 1 : -1;
}

function rangesOverlap(a1: number, a2: number, b1: number, b2: number): boolean {
  const [loA, hiA] = a1 < a2 ? [a1, a2] : [a2, a1];
  const [loB, hiB] = b1 < b2 ? [b1, b2] : [b2, b1];
  return loA <= hiB + 1e-7 && loB <= hiA + 1e-7;
}

function segmentsCross(a: XY, b: XY, c: XY, d: XY): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (o1 === 0 && o2 === 0 && o3 === 0 && o4 === 0) {
    return rangesOverlap(a.x, b.x, c.x, d.x) && rangesOverlap(a.y, b.y, c.y, d.y);
  }
  return o1 * o2 < 0 && o3 * o4 < 0;
}

export function edgesCross(points: XY[]): boolean {
  const { points: open } = stripClosing(points);
  const n = open.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const adjacent = j === i + 1 || (i === 0 && j === n - 1);
      if (adjacent) continue;
      const a = open[i];
      const b = open[(i + 1) % n];
      const c = open[j];
      const d = open[(j + 1) % n];
      if (segmentsCross(a, b, c, d)) return true;
    }
  }
  return false;
}

export function pointInPolygon(p: XY, points: XY[]): boolean {
  const { points: open } = stripClosing(points);
  let inside = false;
  for (let i = 0, j = open.length - 1; i < open.length; j = i, i += 1) {
    const a = open[i];
    const b = open[j];
    const crosses = a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

export function centroid(points: XY[]): XY {
  const { points: open } = stripClosing(points);
  let twice = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < open.length; i += 1) {
    const j = (i + 1) % open.length;
    const cross = open[i].x * open[j].y - open[j].x * open[i].y;
    twice += cross;
    cx += (open[i].x + open[j].x) * cross;
    cy += (open[i].y + open[j].y) * cross;
  }
  if (Math.abs(twice) < 1e-8 || open.length === 0) {
    const sx = open.reduce((sum, p) => sum + p.x, 0);
    const sy = open.reduce((sum, p) => sum + p.y, 0);
    return { x: sx / Math.max(open.length, 1), y: sy / Math.max(open.length, 1) };
  }
  return { x: cx / (3 * twice), y: cy / (3 * twice) };
}

function scanlineInterior(open: XY[]): XY | null {
  const ys = open.map((p) => p.y);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  if (maxY - minY < 1e-9) return null;
  let best: { len: number; x: number; y: number } | null = null;
  for (const t of [0.5, 0.35, 0.65, 0.22, 0.78]) {
    const y = minY + (maxY - minY) * t;
    const xs: number[] = [];
    for (let i = 0; i < open.length; i += 1) {
      const a = open[i];
      const b = open[(i + 1) % open.length];
      if (Math.abs(a.y - b.y) < 1e-12) continue;
      const lo = Math.min(a.y, b.y);
      const hi = Math.max(a.y, b.y);
      if (y < lo || y >= hi) continue;
      xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const len = xs[i + 1] - xs[i];
      if (!best || len > best.len) best = { len, x: (xs[i] + xs[i + 1]) / 2, y };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

/** Centroid when it falls inside the polygon; otherwise a point on the widest interior span. */
export function interiorPoint(points: XY[]): XY | null {
  const { points: open } = stripClosing(points);
  if (open.length < 3) return null;
  const center = centroid(open);
  if (pointInPolygon(center, open)) return center;
  return scanlineInterior(open) ?? center;
}
