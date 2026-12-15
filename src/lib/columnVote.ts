import { cleanToken, clusterRows, type BoxWord, type ColumnRow } from './coordRows';

type Observation = { y: number; h: number; digits: string };

function digitString(row: BoxWord[]): string {
  return row
    .map((word) => cleanToken(word.text))
    .join('')
    .replace(/\D/g, '');
}

/** "358753942" → 358753.942 and "2287406151" → 2287406.151: the printed commas and points are the least reliable marks. */
export function fromDigits(digits: string): number {
  return Number(digits.slice(0, -3) + '.' + digits.slice(-3));
}

function vote(candidates: string[]): string {
  const width = candidates[0].length;
  let out = '';
  for (let position = 0; position < width; position += 1) {
    const counts = new Map<string, number>();
    for (const candidate of candidates) counts.set(candidate[position], (counts.get(candidate[position]) ?? 0) + 1);
    let best = candidates[0][position];
    let bestCount = 0;
    // On a tie the earliest read wins: the caller lists the most trusted scale first.
    for (const candidate of candidates) {
      const count = counts.get(candidate[position]) ?? 0;
      if (count > bestCount) {
        best = candidate[position];
        bestCount = count;
      }
    }
    out += best;
  }
  return out;
}

/**
 * One column read at several scales, all in the same y frame. Each printed row is the digit-by-digit vote of the
 * reads that found the expected number of digits (9 for an east, 10 for a north, three decimals each).
 * The other readings are kept in `alts` for a later check against the printed lengths.
 */
export function voteColumn(reads: BoxWord[][], kind: 'east' | 'north'): ColumnRow[] {
  const expected = kind === 'east' ? 9 : 10;
  const observations: Observation[] = [];
  for (const words of reads) {
    for (const row of clusterRows(words.filter((word) => /\d/.test(word.text)))) {
      const digits = digitString(row);
      if (!digits) continue;
      const top = Math.min(...row.map((word) => word.y0));
      const bottom = Math.max(...row.map((word) => word.y1));
      observations.push({ y: (top + bottom) / 2, h: bottom - top, digits });
    }
  }
  observations.sort((a, b) => a.y - b.y);
  const heights = observations.map((item) => item.h).sort((a, b) => a - b);
  const typical = heights[Math.floor(heights.length / 2)] ?? 20;
  const groups: Observation[][] = [];
  for (const item of observations) {
    const last = groups[groups.length - 1];
    const mean = last ? last.reduce((sum, other) => sum + other.y, 0) / last.length : 0;
    if (last && item.y - mean <= Math.max(10, typical * 0.7)) last.push(item);
    else groups.push([item]);
  }
  const rows: ColumnRow[] = [];
  for (const group of groups) {
    const full = group.filter((item) => item.digits.length === expected);
    if (!full.length) continue;
    const winner = vote(full.map((item) => item.digits));
    const distinct = [...new Set(full.map((item) => item.digits))].filter((digits) => digits !== winner);
    rows.push({
      y: group.reduce((sum, item) => sum + item.y, 0) / group.length,
      h: Math.max(...group.map((item) => item.h)),
      value: fromDigits(winner),
      decimals: 3,
      alts: distinct.map(fromDigits),
    });
  }
  return rows;
}
