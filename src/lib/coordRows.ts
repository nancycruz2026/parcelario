import { correctQueretaro, readCell, type UtmPair } from './utmFix';

export type BoxWord = { text: string; x0: number; y0: number; x1: number; y1: number };

function centerY(word: BoxWord): number {
  return (word.y0 + word.y1) / 2;
}

function overlapAmount(left: BoxWord, right: BoxWord): number {
  return Math.min(left.y1, right.y1) - Math.max(left.y0, right.y0);
}

function overlapsRow(word: BoxWord, row: BoxWord[]): boolean {
  return row.some((other) => {
    const overlap = overlapAmount(word, other);
    const smaller = Math.min(word.y1 - word.y0, other.y1 - other.y0);
    return overlap >= Math.min(18, smaller * 0.45);
  });
}

/** Words whose boxes overlap vertically belong to the same printed row. */
export function clusterRows(words: BoxWord[]): BoxWord[][] {
  const sorted = [...words].sort((a, b) => centerY(a) - centerY(b) || a.x0 - b.x0);
  const rows: BoxWord[][] = [];
  for (const word of sorted) {
    const row = rows.find((group) => overlapsRow(word, group));
    if (row) row.push(word);
    else rows.push([word]);
  }
  return rows.map((row) => row.sort((a, b) => a.x0 - b.x0));
}

function cleanToken(text: string): string {
  return text.replace(/[\]}|Il]/g, (char) => (char === 'I' || char === 'l' || char === '|' || char === ']' || char === '}' ? '1' : char)).replace(/[Oo]/g, '0');
}

/** Join fragments of one coordinate: "376,259" + "053", or "2,277,831." + "180". */
export function joinCoordinate(parts: string[]): string {
  let out = '';
  for (const part of parts) {
    const cleaned = cleanToken(part).replace(/[^\d.,]/g, '');
    if (!cleaned) continue;
    if (!out) {
      out = cleaned;
      continue;
    }
    if (/^\d{3}$/.test(cleaned) && !out.endsWith('.')) out += `.${cleaned}`;
    else out += cleaned;
  }
  return out;
}

function valueFromRow(row: BoxWord[], kind: 'east' | 'north'): number | undefined {
  const joined = joinCoordinate(row.map((word) => word.text));
  const direct = readCell(joined, kind, kind === 'east');
  if (direct != null) return direct;
  const tail = [...row].reverse().find((word) => /\d{3}[.,]\d{3}/.test(cleanToken(word.text)));
  return tail ? readCell(cleanToken(tail.text), kind) : undefined;
}

/** A small fourth row often keeps only "554.262" while the other rows share the 2277 prefix. */
function withSharedPrefix(row: BoxWord[], siblings: number[]): number | undefined {
  if (siblings.length < 2) return undefined;
  const prefixes = siblings.map((value) => String(Math.floor(value)).slice(0, 4));
  if (new Set(prefixes).size !== 1) return undefined;
  const tail = [...row].reverse().map((word) => cleanToken(word.text).replace(/[^\d.,]/g, '')).find((token) => /^\d{3}[.,]\d{3}$/.test(token));
  if (!tail || !prefixes[0]) return undefined;
  return readCell(`${prefixes[0]}${tail.replace(/\D/g, '')}`, 'north');
}

export type ColumnRow = { y: number; h: number; value: number; decimals: number; alt?: number };

function medianOf(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function tokenDecimals(text: string): number {
  const cleaned = cleanToken(text).replace(/[^\d.,]/g, '');
  const tail = cleaned.match(/[.,](\d+)$/);
  // A printed ".262" outranks a guess that only sliced a digit string.
  if (tail) return tail[1].length === 3 ? 4 : tail[1].length;
  const digits = cleaned.replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 11 ? 3 : 0;
}

function inRange(value: number, kind: 'east' | 'north'): boolean {
  return kind === 'east' ? value >= 300_000 && value <= 450_000 : value >= 2_200_000 && value <= 2_400_000;
}

/** Rows of one column. A 2× read is scaled back to the same y as the native read. */
export function columnValues(words: BoxWord[], kind: 'east' | 'north'): ColumnRow[] {
  const groups = clusterRows(words);
  const parsed = groups.map((row) => ({
    row,
    y: centerY(row[Math.floor(row.length / 2)] ?? row[0]),
    h: Math.max(...row.map((word) => word.y1)) - Math.min(...row.map((word) => word.y0)),
    value: valueFromRow(row, kind),
  }));
  const siblings = parsed.flatMap((item) => (item.value != null && inRange(item.value, kind) ? [item.value] : []));
  return parsed
    .map((item) => ({
      y: item.y,
      h: item.h,
      value: item.value ?? (kind === 'north' ? withSharedPrefix(item.row, siblings) : undefined),
      decimals: tokenDecimals(joinCoordinate(item.row.map((word) => word.text))),
    }))
    .filter((row): row is ColumnRow => row.value != null);
}

/**
 * The native read keeps the large type. The enlarged read recovers a smaller last row
 * and a digit the native pass missed, when the two disagree by less than a parcel width.
 */
export function mergeColumnReads(native: BoxWord[], enlarged: BoxWord[], kind: 'east' | 'north'): ColumnRow[] {
  const first = columnValues(native, kind);
  const second = columnValues(enlarged, kind);
  const used = new Set<number>();
  const rows: ColumnRow[] = [];
  const choose = (primary: ColumnRow | undefined, extra: ColumnRow | undefined): number | undefined => {
    const precise = (row: ColumnRow | undefined) => (row && inRange(row.value, kind) ? row.value : undefined);
    const left = precise(primary);
    const right = precise(extra);
    if (left != null && right != null && primary && extra) {
      const gap = Math.abs(left - right);
      if (gap < 1) return extra.decimals > primary.decimals ? right : left;
      if (gap < 30 && extra.decimals >= primary.decimals && extra.decimals >= 3) return right;
      return left;
    }
    return left ?? right ?? primary?.value ?? extra?.value;
  };
  for (const row of first) {
    let best = -1;
    let bestDistance = Infinity;
    second.forEach((other, index) => {
      if (used.has(index)) return;
      const distance = Math.abs(row.y - other.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    });
    const match = best >= 0 && bestDistance <= Math.max(row.h, 28) ? second[best] : undefined;
    if (match) used.add(best);
    const value = choose(row, match);
    if (value != null) {
      const other = value === row.value ? match?.value : row.value;
      rows.push({
        y: row.y,
        h: Math.max(row.h, match?.h ?? 0),
        value,
        decimals: Math.max(row.decimals, match?.decimals ?? 0),
        alt: other != null && Math.abs(other - value) > 0.0005 ? other : undefined,
      });
    }
  }
  second.forEach((other, index) => {
    if (used.has(index)) return;
    const value = choose(undefined, other);
    if (value != null) rows.push({ ...other, value });
  });
  const ordered = rows.sort((a, b) => a.y - b.y);
  const pool = ordered.flatMap((row) => [row.value, row.alt].filter((value): value is number => value != null && inRange(value, kind)));
  const center = medianOf(pool);
  return ordered.map((row) => {
    if (row.alt == null || !inRange(row.alt, kind)) return row;
    return Math.abs(row.alt - center) + 0.5 < Math.abs(row.value - center) ? { ...row, value: row.alt } : row;
  });
}

/**
 * Several reads of one column at different scales. Each row is matched by height and every digit is
 * decided by the reads that agree; a blurry scan rarely garbles the same digit in all of them.
 * Reads come in priority order, best first.
 */
export function voteColumnReads(reads: BoxWord[][], kind: 'east' | 'north'): ColumnRow[] {
  const intDigits = kind === 'east' ? 6 : 7;
  type Member = { row: ColumnRow; rank: number };
  const groups: Array<{ y: number; h: number; members: Member[] }> = [];
  reads.forEach((words, rank) => {
    const used = new Set<number>();
    for (const row of columnValues(words, kind)) {
      if (!inRange(row.value, kind)) continue;
      let best = -1;
      let bestDistance = Infinity;
      groups.forEach((group, index) => {
        if (used.has(index) || group.members.some((member) => member.rank === rank)) return;
        const distance = Math.abs(group.y - row.y);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      });
      if (best >= 0 && bestDistance <= Math.max(groups[best].h, row.h, 28)) {
        used.add(best);
        groups[best].members.push({ row, rank });
      } else {
        groups.push({ y: row.y, h: row.h, members: [{ row, rank }] });
        used.add(groups.length - 1);
      }
    }
  });
  const result: ColumnRow[] = [];
  for (const group of groups.sort((a, b) => a.y - b.y)) {
    const first = [...group.members].sort((a, b) => a.rank - b.rank)[0];
    const full = group.members.filter((member) => member.row.decimals >= 4);
    const voters = full.filter((member) => member.row.value.toFixed(3).split('.')[0].length === intDigits);
    let value = first.row.value;
    if (voters.length >= 2) {
      const strings = voters.map((member) => member.row.value.toFixed(3).replace('.', ''));
      let digits = '';
      for (let i = 0; i < strings[0].length; i += 1) {
        const score = new Map<string, number>();
        voters.forEach((member, index) => {
          const digit = strings[index][i];
          score.set(digit, (score.get(digit) ?? 0) + 1 - member.rank * 0.01);
        });
        digits += [...score.entries()].sort((a, b) => b[1] - a[1])[0][0];
      }
      value = Number(`${digits.slice(0, intDigits)}.${digits.slice(intDigits)}`);
    } else if (voters.length === 1) {
      value = voters[0].row.value;
    }
    result.push({ y: first.row.y, h: Math.max(...group.members.map((member) => member.row.h)), value, decimals: Math.max(...group.members.map((member) => member.row.decimals)) });
  }
  return result;
}

export function pairVotedReads(eastReads: BoxWord[][], northReads: BoxWord[][]): UtmPair[] {
  return pairRows(voteColumnReads(eastReads, 'east'), voteColumnReads(northReads, 'north'));
}

function pairRows(eastRows: ColumnRow[], northRows: ColumnRow[]): UtmPair[] {
  const used = new Set<number>();
  const pairs: Array<UtmPair & { yPos: number }> = [];
  for (const east of eastRows) {
    let best = -1;
    let bestDistance = Infinity;
    northRows.forEach((north, index) => {
      if (used.has(index)) return;
      const distance = Math.abs(east.y - north.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    });
    const limit = Math.max(east.h, best >= 0 ? northRows[best].h : 0, 30);
    if (best >= 0 && bestDistance <= limit) {
      used.add(best);
      pairs.push({ x: east.value, y: northRows[best].value, yPos: east.y });
    }
  }
  const ordered = pairs.sort((a, b) => a.yPos - b.yPos).map(({ x, y }) => ({ x, y }));
  const corrected = correctQueretaro(ordered);
  return corrected.length >= 3 ? corrected : ordered.filter((point) => point.x >= 300_000 && point.y >= 2_200_000);
}

/** Pair two scales of the same two columns. Each scale's words share one y origin. */
export function pairColumnReads(
  eastNative: BoxWord[],
  eastEnlarged: BoxWord[],
  northNative: BoxWord[],
  northEnlarged: BoxWord[],
): UtmPair[] {
  return pairRows(mergeColumnReads(eastNative, eastEnlarged, 'east'), mergeColumnReads(northNative, northEnlarged, 'north'));
}

/**
 * Pair an easting column with a northing column using each word's vertical position.
 * Words on the same printed line share a y range, so a shifted flattened string cannot swap them.
 */
export function pairColumns(eastWords: BoxWord[], northWords: BoxWord[]): UtmPair[] {
  return pairRows(columnValues(eastWords, 'east'), columnValues(northWords, 'north'));
}
