import type { BoxWord } from './coordRows';
import type { CoordColumns } from './tableGrid';

export type WordColumns = CoordColumns & { distance?: [number, number] };

function digitCount(text: string): number {
  return (text.match(/\d/g) ?? []).length;
}

function hasSeparator(text: string): boolean {
  return /[.,]/.test(text);
}

function medianOf(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

type Cluster = { words: BoxWord[]; center: number };

/** Words whose horizontal centers sit within `gap` of the cluster they join. */
function clusterByX(words: BoxWord[], gap: number): Cluster[] {
  const sorted = [...words].sort((a, b) => (a.x0 + a.x1) / 2 - (b.x0 + b.x1) / 2);
  const groups: Cluster[] = [];
  for (const word of sorted) {
    const center = (word.x0 + word.x1) / 2;
    const last = groups[groups.length - 1];
    if (last && center - last.center <= gap) {
      last.words.push(word);
      last.center = medianOf(last.words.map((item) => (item.x0 + item.x1) / 2));
    } else {
      groups.push({ words: [word], center });
    }
  }
  return groups;
}

/**
 * Columns of a small, dense UTM table with no usable ruling. Found from the printed coordinates
 * themselves: two vertical stacks of long decimal numbers (east, then north) seen in a page-level read.
 */
export function findColumnsByWords(words: BoxWord[]): WordColumns | null {
  const long = words.filter((word) => {
    const digits = digitCount(word.text);
    return digits >= 8 && digits <= 11 && hasSeparator(word.text) && !/[-/]/.test(word.text);
  });
  if (long.length < 6) return null;
  const heights = long.map((word) => word.y1 - word.y0).filter((value) => value > 0);
  const height = medianOf(heights) || 20;
  const stacks = clusterByX(long, Math.max(40, height * 2.5)).filter((stack) => stack.words.length >= 4);
  if (stacks.length < 2) return null;
  const chosen = [...stacks].sort((a, b) => b.words.length - a.words.length).slice(0, 2).sort((a, b) => a.center - b.center);
  const [eastStack, northStack] = chosen;
  const span = (stack: Cluster): [number, number] => [
    Math.min(...stack.words.map((word) => word.x0)),
    Math.max(...stack.words.map((word) => word.x1)),
  ];
  const east = span(eastStack);
  const north = span(northStack);
  if (north[0] - east[1] > (east[1] - east[0]) * 1.2) return null;
  const ys = [...eastStack.words, ...northStack.words].map((word) => (word.y0 + word.y1) / 2).sort((a, b) => a - b);
  const steps = ys.slice(1).map((value, index) => value - ys[index]).filter((step) => step > height * 0.6);
  const pitch = Math.max(height * 1.2, medianOf(steps) || height * 1.6);
  const top = Math.max(0, Math.min(...ys) - pitch * 1.7);
  const bottom = Math.max(...ys) + pitch * 1.3;

  const eastWidth = east[1] - east[0];
  const inRows = (word: BoxWord) => (word.y0 + word.y1) / 2 >= top && (word.y0 + word.y1) / 2 <= bottom;
  const distances = words.filter((word) => {
    const digits = digitCount(word.text);
    const center = (word.x0 + word.x1) / 2;
    return (
      digits >= 4 &&
      digits <= 6 &&
      /^\d{1,3}[.,]\d{3}$/.test(word.text.replace(/[^\d.,]/g, '')) &&
      center < east[0] &&
      center > east[0] - eastWidth * 1.3 &&
      inRows(word)
    );
  });
  let distance: [number, number] | undefined;
  if (distances.length >= 3) {
    distance = [Math.min(...distances.map((word) => word.x0)), Math.max(...distances.map((word) => word.x1))];
  }
  return {
    east,
    north,
    top: Math.round(top),
    bottom: Math.round(bottom),
    rows: [],
    distance,
  };
}
