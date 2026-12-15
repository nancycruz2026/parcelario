import { clusterRows, type BoxWord, type PlacedPair } from './coordRows';
import { oneDigitVariants } from './utmFix';

export type DistanceRow = { y: number; values: number[] };

function readDistance(text: string): number | undefined {
  const cleaned = text
    .replace(/[Oo]/g, '0')
    .replace(/[Il|]/g, '1')
    .replace(/[^\d.,]/g, '');
  if (!cleaned) return undefined;
  const separator = Math.max(cleaned.lastIndexOf('.'), cleaned.lastIndexOf(','));
  let value: number;
  if (separator >= 0) {
    const whole = cleaned.slice(0, separator).replace(/\D/g, '');
    const decimals = cleaned.slice(separator + 1).replace(/\D/g, '');
    if (!whole || decimals.length !== 3) return undefined;
    value = Number(`${whole}.${decimals}`);
  } else {
    const digits = cleaned.replace(/\D/g, '');
    if (digits.length < 4 || digits.length > 7) return undefined;
    value = Number(`${digits.slice(0, -3)}.${digits.slice(-3)}`);
  }
  return Number.isFinite(value) && value > 0.05 && value < 20_000 ? value : undefined;
}

/** Rows of a DISTANCIA column. Two scales of the same crop share one y origin; both readings are kept. */
export function distanceRows(...reads: BoxWord[][]): DistanceRow[] {
  const rows: DistanceRow[] = [];
  for (const words of reads) {
    for (const row of clusterRows(words.filter((word) => /\d/.test(word.text)))) {
      const value = readDistance(row.map((word) => word.text).join(''));
      if (value == null) continue;
      const y = row.reduce((sum, word) => sum + (word.y0 + word.y1) / 2, 0) / row.length;
      const height = Math.max(...row.map((word) => word.y1)) - Math.min(...row.map((word) => word.y0));
      const near = rows.find((item) => Math.abs(item.y - y) <= Math.max(14, height * 0.6));
      if (near) {
        if (!near.values.some((known) => Math.abs(known - value) < 0.0005)) near.values.push(value);
      } else {
        rows.push({ y, values: [value] });
      }
    }
  }
  return rows.sort((a, b) => a.y - b.y);
}

function tolerance(distance: number): number {
  return 0.03 + distance * 0.0002;
}

type Edge = { from: number; to: number; values: number[] };

function edgeCost(points: Array<{ x: number; y: number }>, edge: Edge): number {
  const a = points[edge.from];
  const b = points[edge.to];
  const length = Math.hypot(a.x - b.x, a.y - b.y);
  return Math.min(...edge.values.map((value) => Math.max(0, Math.abs(length - value) - tolerance(value))));
}

function matchRows(count: number, ys: number[], rows: DistanceRow[]): Array<DistanceRow | undefined> {
  if (count < 2) return ys.map(() => undefined);
  const pitch = (ys[ys.length - 1] - ys[0]) / Math.max(1, ys.length - 1);
  const limit = Math.max(12, pitch * 0.55);
  const taken = new Set<number>();
  return ys.map((y) => {
    let best = -1;
    let gap = Infinity;
    rows.forEach((row, index) => {
      if (taken.has(index)) return;
      const delta = Math.abs(row.y - y);
      if (delta < gap) {
        gap = delta;
        best = index;
      }
    });
    if (best < 0 || gap > limit) return undefined;
    taken.add(best);
    return rows[best];
  });
}

function buildEdges(matched: Array<DistanceRow | undefined>, shift: 0 | 1): Edge[] {
  const count = matched.length;
  const edges: Edge[] = [];
  matched.forEach((row, index) => {
    if (!row) return;
    // Shift 0: the row lists the lado that starts at its own vertex. Shift 1: the lado that ends there.
    const from = shift === 0 ? index : (index - 1 + count) % count;
    const to = shift === 0 ? (index + 1) % count : index;
    edges.push({ from, to, values: row.values });
  });
  return edges;
}

function agreeing(points: Array<{ x: number; y: number }>, edges: Edge[]): number {
  return edges.filter((edge) => edgeCost(points, edge) === 0).length;
}

export type Repair = { points: Array<{ x: number; y: number }>; fixed: number[]; edges: number; agreeing: number };

/**
 * A table prints the length of every lado beside the coordinates, so a misread digit shows up as
 * two lengths that do not match the neighbouring vertices. Try one wrong digit per coordinate (and one
 * in each) and keep the vertex that makes its lengths agree again.
 */
export function repairWithDistances(points: PlacedPair[], rows: DistanceRow[]): Repair {
  const plain = points.map(({ x, y }) => ({ x, y }));
  const none: Repair = { points: plain, fixed: [], edges: 0, agreeing: 0 };
  if (points.length < 3 || rows.length < 3) return none;
  const matched = matchRows(points.length, points.map((point) => point.yPos), rows);
  if (matched.filter(Boolean).length < 3) return none;
  const options = ([0, 1] as const).map((shift) => {
    const edges = buildEdges(matched, shift);
    return { shift, edges, good: agreeing(plain, edges) };
  });
  options.sort((a, b) => b.good - a.good);
  const chosen = options[0];
  if (chosen.edges.length < 3) return none;

  const work = plain.map((point) => ({ ...point }));
  const fixed = new Set<number>();
  const incidentOf = (index: number) => chosen.edges.filter((edge) => edge.from === index || edge.to === index);
  const attempt = (index: number, allowed: 1 | 2): { x: number; y: number; gain: number } | null => {
    const incident = incidentOf(index);
    if (!incident.length) return null;
    const total = () => incident.reduce((sum, edge) => sum + edgeCost(work, edge), 0);
    const base = total();
    if (base === 0) return null;
    const original = { ...work[index] };
    const xs = [original.x, ...(points[index].altX ?? []), ...oneDigitVariants(original.x)].filter((value) => value > 100_000 && value < 900_000);
    const ys = [original.y, ...(points[index].altY ?? []), ...oneDigitVariants(original.y)].filter((value) => value > 1_000_000 && value < 3_700_000);
    let best = { x: original.x, y: original.y, cost: base, changes: 0 };
    for (const x of xs) {
      for (const y of ys) {
        const changes = (x === original.x ? 0 : 1) + (y === original.y ? 0 : 1);
        if (!changes || changes > allowed) continue;
        work[index].x = x;
        work[index].y = y;
        const cost = total();
        if (cost < best.cost - 1e-9 || (Math.abs(cost - best.cost) < 1e-9 && changes < best.changes && changes > 0)) {
          best = { x, y, cost, changes };
        }
      }
    }
    work[index].x = original.x;
    work[index].y = original.y;
    // A wrong digit in one coordinate is the likely cause; two at once is believed only when every length agrees.
    const settled = best.cost === 0 && (allowed === 1 ? incident.length >= 2 || best.changes === 1 : incident.length >= 2);
    const clearly = allowed === 1 && incident.length >= 2 && best.cost < base * 0.3 && base - best.cost > 0.5;
    if (best.changes === 0 || !(settled || clearly)) return null;
    return { x: best.x, y: best.y, gain: base - best.cost };
  };
  // One repair at a time, the one that settles the most length error first: a misread vertex also
  // makes its neighbours look wrong, and fixing a neighbour would hide it. One changed coordinate
  // everywhere first, so that two changes at once can only explain what is left.
  for (const allowed of [1, 2] as const) {
    for (let round = 0; round < work.length * 2; round += 1) {
      let pick: { index: number; x: number; y: number; gain: number } | null = null;
      for (let index = 0; index < work.length; index += 1) {
        if (fixed.has(index)) continue;
        const found = attempt(index, allowed);
        if (found && (!pick || found.gain > pick.gain)) pick = { index, ...found };
      }
      if (!pick) break;
      work[pick.index].x = pick.x;
      work[pick.index].y = pick.y;
      fixed.add(pick.index);
    }
  }
  return {
    points: work,
    fixed: [...fixed].sort((a, b) => a - b),
    edges: chosen.edges.length,
    agreeing: agreeing(work, chosen.edges),
  };
}
