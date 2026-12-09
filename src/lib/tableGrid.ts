export type Grid = {
  rows: Array<[number, number]>;
  east: [number, number];
  north: [number, number];
};

function longestDarkRun(
  gray: Uint8Array,
  width: number,
  index: number,
  horizontal: boolean,
  length: number,
  threshold = 120,
): number {
  let best = 0;
  let run = 0;
  for (let i = 0; i < length; i += 1) {
    const pixel = horizontal ? gray[index * width + i] : gray[i * width + index];
    if (pixel < threshold) {
      run += 1;
      if (run > best) best = run;
    } else {
      run = 0;
    }
  }
  return best;
}

function clusters(marks: number[]): number[] {
  const groups: number[][] = [];
  for (const mark of marks) {
    const last = groups[groups.length - 1];
    if (!last || mark - last[last.length - 1] > 4) groups.push([mark]);
    else last.push(mark);
  }
  return groups.map((group) => Math.round((group[0] + group[group.length - 1]) / 2));
}

/** Like clusters(), but drops a mark made of fewer than minCount neighbouring pixels (specks on a scan). */
function solidClusters(marks: number[], minCount: number): number[] {
  const groups: number[][] = [];
  for (const mark of marks) {
    const last = groups[groups.length - 1];
    if (!last || mark - last[last.length - 1] > 4) groups.push([mark]);
    else last.push(mark);
  }
  return groups.filter((group) => group.length >= minCount).map((group) => Math.round((group[0] + group[group.length - 1]) / 2));
}

export type CoordColumns = {
  east: [number, number];
  north: [number, number];
  top: number;
  bottom: number;
  rows: number[];
};

function marksAt(
  gray: Uint8Array,
  width: number,
  height: number,
  horizontal: boolean,
  minFraction: number,
  y0 = 0,
  y1 = height,
  threshold = 120,
): number[] {
  const marks: number[] = [];
  if (horizontal) {
    const minRun = Math.max(180, Math.round(width * minFraction));
    for (let y = 0; y < height; y += 1) {
      if (longestDarkRun(gray, width, y, true, width, threshold) >= minRun) marks.push(y);
    }
    return marks;
  }
  const span = Math.max(1, y1 - y0);
  for (let x = 0; x < width; x += 1) {
    let run = 0;
    let best = 0;
    for (let y = y0; y <= y1 && y < height; y += 1) {
      if (gray[y * width + x] < threshold) {
        run += 1;
        if (run > best) best = run;
      } else run = 0;
    }
    if (best >= span * minFraction) marks.push(x);
  }
  return marks;
}

/** The ruled band, not every dark line on the page. A faint last row still sits inside one extra gap. */
function tableBand(rows: number[], width: number): { lines: number[]; gap: number } | null {
  // Row spacing depends on the scan: a big photo of the table is ~70 px per row, a full
  // page scan with a small table is ~30 px. Scale the limits to the image width.
  const minLine = Math.max(16, Math.round(width * 0.011));
  const minTypical = Math.max(18, Math.round(width * 0.012));
  let best: { lines: number[]; gap: number } | null = null;
  for (let start = 0; start < rows.length; start += 1) {
    for (let end = start + 3; end < rows.length; end += 1) {
      const lines = rows.slice(start, end + 1);
      const gaps = lines.slice(1).map((row, index) => row - lines[index]);
      if (gaps.some((gap) => gap < minLine)) continue;
      const gap = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 0;
      if (gap < minTypical || gap > 520) continue;
      if (gaps.some((item) => item < gap * 0.45 || item > gap * 2.3)) continue;
      if (!best || lines.length > best.lines.length) best = { lines, gap };
    }
  }
  if (!best) return null;
  // A stray rule below the table (another box, a page border) is not a row of this table.
  const trimmed = best.lines.slice();
  while (trimmed.length > 4 && trimmed[trimmed.length - 1] - trimmed[trimmed.length - 2] > best.gap * 1.5) trimmed.pop();
  return { lines: trimmed, gap: best.gap };
}

/**
 * Every pair of neighbouring columns that could be East and North, best guess first.
 * A table also has convergence and scale columns of the same width, so the caller reads
 * each candidate and keeps the first one that holds real coordinates.
 */
export function findCoordColumnCandidates(gray: Uint8Array, width: number, height: number): CoordColumns[] {
  const marks = marksAt(gray, width, height, true, 0.2, 0, height, 165);
  // Thick rules first, so specks on a scan do not break the rows; thin clean rules still work.
  const band = tableBand(solidClusters(marks, 4), width) ?? tableBand(clusters(marks), width);
  if (!band) return [];
  const firstLine = band.lines[0];
  const last = band.lines[band.lines.length - 1];
  // The rule above the first data row is often too faint to count as a line, so the first row would be cut off.
  const top = Math.max(0, firstLine - Math.round(band.gap * 0.95));
  const bottom = Math.min(height - 1, last + Math.round(band.gap * 1.2));
  const vertical = clusters(marksAt(gray, width, height, false, 0.32, firstLine, last, 165));
  if (vertical.length < 2) return [];
  const bounds = [0, ...vertical, width];
  const spans = bounds.slice(0, -1).map((start, index) => ({
    start,
    end: bounds[index + 1],
    width: bounds[index + 1] - start,
  }));
  const found: CoordColumns[] = [];
  for (let index = 0; index < spans.length - 1; index += 1) {
    const left = spans[index];
    const right = spans[index + 1];
    if (!left || !right) continue;
    const narrow = Math.min(left.width, right.width);
    const wide = Math.max(left.width, right.width);
    if (narrow < width * 0.05 || wide > width * 0.5) continue;
    if (wide / narrow > 1.45) continue;
    found.push({ east: [left.start, left.end], north: [right.start, right.end], top, bottom, rows: band.lines });
  }
  // The last matching pair was the first choice before candidates existed.
  return found.reverse();
}

/** East and north columns of a ruled UTM table, from the long grid lines. */
export function findCoordColumns(gray: Uint8Array, width: number, height: number): CoordColumns | null {
  return findCoordColumnCandidates(gray, width, height)[0] ?? null;
}

/** A ruled construction table: several evenly spaced horizontal lines and at least two columns. */
export function findConstructionGrid(gray: Uint8Array, width: number, height: number): Grid | null {
  const minRun = Math.max(220, Math.round(width * 0.22));
  const horizontal: number[] = [];
  for (let y = 0; y < height; y += 1) {
    if (longestDarkRun(gray, width, y, true, width) >= minRun) horizontal.push(y);
  }
  const rows = clusters(horizontal);
  if (rows.length < 6) return null;
  const gaps = rows.slice(1).map((row, index) => row - rows[index]);
  const sorted = [...gaps].sort((a, b) => a - b);
  const typical = sorted[Math.floor(sorted.length / 2)] ?? 0;
  if (typical < 12) return null;
  const regular = rows.filter((row, index) => {
    if (index === 0) return true;
    const gap = row - rows[index - 1];
    return gap > typical * 0.55 && gap < typical * 2.4;
  });
  if (regular.length < 6) return null;
  const top = regular[0];
  const bottom = regular[regular.length - 1];
  const span = bottom - top;
  const vertical: number[] = [];
  for (let x = 0; x < width; x += 1) {
    let run = 0;
    let best = 0;
    for (let y = top; y <= bottom; y += 1) {
      if (gray[y * width + x] < 120) {
        run += 1;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }
    if (best >= span * 0.45) vertical.push(x);
  }
  const lines = clusters(vertical);
  if (lines.length < 2) return null;
  const bounds = [0, ...lines, width];
  const spans = bounds.slice(0, -1).map((start, index) => ({
    start,
    end: bounds[index + 1],
    width: bounds[index + 1] - start,
  }));
  const wide = [...spans].sort((a, b) => b.width - a.width);
  const first = wide[0];
  const second = wide.find((span) => span !== first && span.width > first.width * 0.45);
  if (!first || !second) return null;
  const columns = [first, second].sort((a, b) => a.start - b.start);
  const dataRows: Array<[number, number]> = [];
  for (let index = 0; index < regular.length - 1; index += 1) {
    const gap = regular[index + 1] - regular[index];
    if (gap < typical * 0.55) continue;
    dataRows.push([regular[index], regular[index + 1]]);
  }
  if (dataRows.length < 4) return null;
  return {
    rows: dataRows,
    east: [columns[0].start, columns[0].end],
    north: [columns[1].start, columns[1].end],
  };
}
