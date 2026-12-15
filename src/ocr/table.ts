import { voteColumn } from '../lib/columnVote';
import { placeColumnReads, placeRows, type BoxWord, type PlacedPair } from '../lib/coordRows';
import { distanceRows, repairWithDistances } from '../lib/distanceRepair';
import { findCoordColumnCandidates, findCoordColumns, type CoordColumns } from '../lib/tableGrid';
import { findColumnsByWords } from '../lib/tableWords';
import type { DetailSource } from './detail';

function grayOf(source: HTMLCanvasElement): { gray: Uint8Array; width: number; height: number } | null {
  const ctx = source.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const image = ctx.getImageData(0, 0, source.width, source.height);
  const gray = new Uint8Array(source.width * source.height);
  for (let i = 0, p = 0; i < image.data.length; i += 4, p += 1) gray[p] = image.data[i];
  return { gray, width: source.width, height: source.height };
}

function crop(source: HTMLCanvasElement, x0: number, y0: number, x1: number, y1: number): HTMLCanvasElement | null {
  const width = Math.max(1, Math.round(x1 - x0));
  const height = Math.max(1, Math.round(y1 - y0));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, x0, y0, width, height, 0, 0, width, height);
  return canvas;
}

function enlarge(source: HTMLCanvasElement, factor: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(source.width * factor);
  canvas.height = Math.round(source.height * factor);
  const ctx = canvas.getContext('2d');
  if (!ctx) return source;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function downscale(words: BoxWord[], factor: number): BoxWord[] {
  return words.map((word) => ({
    text: word.text,
    x0: word.x0 / factor,
    y0: word.y0 / factor,
    x1: word.x1 / factor,
    y1: word.y1 / factor,
  }));
}

type Columns = CoordColumns & { distance?: [number, number] };
type Detail = { render: DetailSource; angle: number };

type Frame = { canvas: HTMLCanvasElement; scale: number; map: (x: number, y: number) => { x: number; y: number } };

/** The table cut from the original page, straightened the way the page read was, with a map from page-read pixels. */
async function highResolutionFrame(source: HTMLCanvasElement, columns: Columns, detail: Detail): Promise<Frame | null> {
  const width = source.width;
  const height = source.height;
  const left = Math.max(0, Math.min(columns.east[0], columns.north[0], columns.distance?.[0] ?? Infinity) - 40);
  const right = Math.min(width, Math.max(columns.east[1], columns.north[1]) + 40);
  const top = Math.max(0, columns.top - 20);
  const bottom = Math.min(height, columns.bottom + 20);
  const turn = (-detail.angle * Math.PI) / 180;
  const cx = width / 2;
  const cy = height / 2;
  const toSource = (x: number, y: number) => {
    const dx = x - cx;
    const dy = y - cy;
    const cos = Math.cos(-turn);
    const sin = Math.sin(-turn);
    return { x: dx * cos - dy * sin + cx, y: dx * sin + dy * cos + cy };
  };
  const corners = [toSource(left, top), toSource(right, top), toSource(left, bottom), toSource(right, bottom)];
  const x0 = Math.max(0, Math.min(...corners.map((point) => point.x)) - 8);
  const y0 = Math.max(0, Math.min(...corners.map((point) => point.y)) - 8);
  const x1 = Math.min(width, Math.max(...corners.map((point) => point.x)) + 8);
  const y1 = Math.min(height, Math.max(...corners.map((point) => point.y)) + 8);
  if (x1 - x0 < 50 || y1 - y0 < 30) return null;
  const raw = await detail.render({ x0: x0 / width, y0: y0 / height, x1: x1 / width, y1: y1 / height }, Math.round((x1 - x0) * 1.5));
  if (!raw || raw.width < 50 || raw.height < 30) return null;
  const scale = raw.width / (x1 - x0);
  const canvas = document.createElement('canvas');
  canvas.width = raw.width;
  canvas.height = raw.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(turn);
  ctx.drawImage(raw, -raw.width / 2, -raw.height / 2);
  ctx.restore();
  const map = (x: number, y: number) => {
    const point = toSource(x, y);
    const dx = (point.x - x0) * scale - canvas.width / 2;
    const dy = (point.y - y0) * scale - canvas.height / 2;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    return { x: dx * cos - dy * sin + canvas.width / 2, y: dx * sin + dy * cos + canvas.height / 2 };
  };
  return { canvas, scale, map };
}

const SCALES = [2, 1, 3];

/** A column read at three sizes, all brought back to the crop's own pixels. */
async function readScales(
  canvas: HTMLCanvasElement | null,
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
  whitelist = true,
): Promise<BoxWord[][]> {
  if (!canvas) return [];
  const reads: BoxWord[][] = [];
  for (const factor of SCALES) {
    const words = await recognizeWords(factor === 1 ? canvas : enlarge(canvas, factor), whitelist);
    reads.push(factor === 1 ? words : downscale(words, factor));
  }
  return reads;
}

async function readFromOriginal(
  source: HTMLCanvasElement,
  columns: Columns,
  ruled: boolean,
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
  detail: Detail,
): Promise<Array<{ x: number; y: number }> | null> {
  const frame = await highResolutionFrame(source, columns, detail);
  if (!frame) return null;
  const middle = (columns.top + columns.bottom) / 2;
  const at = (x: number) => frame.map(x, middle).x;
  const pad = (ruled ? -8 : 8) * frame.scale;
  const topY = Math.max(0, frame.map(columns.east[0], columns.top).y);
  const bottomY = Math.min(frame.canvas.height, frame.map(columns.east[0], columns.bottom).y);
  const span = (range: [number, number]) => crop(frame.canvas, at(range[0]) - pad, topY, at(range[1]) + pad, bottomY);
  const eastReads = await readScales(span(columns.east), recognizeWords);
  const northReads = await readScales(span(columns.north), recognizeWords);
  const eastRows = voteColumn(eastReads, 'east');
  const northRows = voteColumn(northReads, 'north');
  if (eastRows.length < 3 || northRows.length < 3) return null;
  const placed = placeRows(eastRows, northRows);
  if (placed.length < 3) return null;
  let points: Array<{ x: number; y: number }> = placed;
  if (columns.distance) {
    const reads = await readScales(span(columns.distance), recognizeWords);
    const repair = repairWithDistances(placed, distanceRows(...reads));
    points = repair.points;
  }
  return points;
}

/**
 * Rows of a UTM construction table as "TABLA / i x y / FIN TABLA".
 * `pageWords` (or a function that reads them, only called when the table has no usable ruling) are the words
 * of a page-level sparse read: they locate a small, dense table. `detail` draws the same table from the
 * original page, at full resolution, where small digits are far easier to read.
 */
type HeaderBox = { x0: number; y0: number; x1: number; y1: number };

function constructionHeading(words: BoxWord[]): HeaderBox | null {
  const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '');
  const titles = words.filter((word) => /construc/i.test(plain(word.text)));
  for (const title of titles) {
    const y = (title.y0 + title.y1) / 2;
    const height = Math.max(10, title.y1 - title.y0);
    const cuadro = words.find((word) => {
      if (word === title || !/cuadro/i.test(plain(word.text))) return false;
      const mid = (word.y0 + word.y1) / 2;
      return Math.abs(mid - y) <= height * 1.3 && word.x1 <= title.x1 + 12;
    });
    const combined = /cuadro/i.test(plain(title.text)) || /construcci/i.test(plain(title.text));
    if (!cuadro && !combined) continue;
    const pieces = cuadro ? [cuadro, title] : [title];
    return {
      x0: Math.min(...pieces.map((word) => word.x0)),
      y0: Math.min(...pieces.map((word) => word.y0)),
      x1: Math.max(...pieces.map((word) => word.x1)),
      y1: Math.max(...pieces.map((word) => word.y1)),
    };
  }
  return null;
}

/**
 * A plano prints the construction table small, under its own heading. The page-wide grid is the map,
 * so the heading is what locates the table; the original scan is then read at the table's own size.
 */
async function readUnderHeading(
  source: HTMLCanvasElement,
  words: BoxWord[],
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
  detail: Detail,
): Promise<string> {
  const header = constructionHeading(words);
  if (!header) return '';
  const titleWidth = Math.max(48, header.x1 - header.x0);
  const titleHeight = Math.max(12, header.y1 - header.y0);
  const box: Columns = {
    east: [Math.max(0, header.x0 - titleWidth * 0.9), Math.min(source.width, header.x1 + titleWidth * 1.25)],
    north: [Math.max(0, header.x0 - titleWidth * 0.9), Math.min(source.width, header.x1 + titleWidth * 1.25)],
    top: Math.max(0, header.y1 - titleHeight * 0.3),
    bottom: Math.min(source.height, header.y1 + Math.max(titleHeight * 20, source.height * 0.18)),
    rows: [],
  };
  const frame = await highResolutionFrame(source, box, detail);
  if (!frame) return '';
  const read = await readFrameTable(frame.canvas, recognizeWords);
  if (!read) return '';
  const lines = read.rows.map((point, index) => `${read.labels?.[index] ?? index + 1} ${point.x.toFixed(3)} ${point.y.toFixed(3)}`);
  return `TABLA\n${lines.join('\n')}\nFIN TABLA`;
}

function fromDigits(digits: string): number {
  return Number(`${digits.slice(0, -3)}.${digits.slice(-3)}`);
}

function voteDigits(candidates: string[]): string {
  const width = candidates[0]?.length ?? 0;
  let out = '';
  for (let position = 0; position < width; position += 1) {
    const counts = new Map<string, number>();
    for (const candidate of candidates) counts.set(candidate[position] ?? '', (counts.get(candidate[position] ?? '') ?? 0) + 1);
    let best = candidates[0]?.[position] ?? '';
    let bestCount = 0;
    for (const candidate of candidates) {
      const count = counts.get(candidate[position] ?? '') ?? 0;
      if (count > bestCount) {
        best = candidate[position] ?? '';
        bestCount = count;
      }
    }
    out += best;
  }
  return out;
}

async function cellDigits(
  canvas: HTMLCanvasElement,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
): Promise<string[]> {
  const cell = crop(canvas, x0 + 2, y0 + 2, x1 - 2, y1 - 2);
  if (!cell || cell.width < 8 || cell.height < 8) return [];
  const sharp = contrastCanvas(cell);
  const found: string[] = [];
  for (const factor of [4]) {
    const words = await recognizeWords(enlarge(sharp, factor), true);
    const digits = words.map((word) => word.text.replace(/\D/g, '')).join('');
    if (digits.length >= 4 && digits.length <= 11) found.push(digits);
  }
  return found;
}

function contrastCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return source;
  ctx.drawImage(source, 0, 0);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const samples: number[] = [];
  for (let i = 0; i < data.length; i += 16) samples.push(data[i]);
  samples.sort((a, b) => a - b);
  const low = samples[Math.floor(samples.length * 0.08)] ?? 0;
  const high = samples[Math.floor(samples.length * 0.92)] ?? 255;
  const span = Math.max(1, high - low);
  for (let i = 0; i < data.length; i += 4) {
    const value = Math.max(0, Math.min(255, ((data[i] - low) / span) * 255));
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

type CellRow = { y: number; x: number; yNorth: number; eastDigits: string[]; northDigits: string[] };

type Span = [number, number];

/** One cell per row of the ruled table. Columns are named by how many digits they hold: 9 east, 10 north. */
async function readFrameTable(
  canvas: HTMLCanvasElement,
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
): Promise<{ rows: PlacedPair[]; labels: string[] | null } | null> {
  const view = grayOf(canvas);
  if (!view) return null;
  const candidates = findCoordColumnCandidates(view.gray, view.width, view.height);
  if (!candidates.length || candidates[0].rows.length < 5) return null;
  const lines = candidates[0].rows;
  const edges = [...new Set(candidates.flatMap((item) => [item.east[0], item.east[1], item.north[0], item.north[1]]))].sort((a, b) => a - b);
  const spans: Span[] = [];
  for (let index = 0; index < edges.length - 1; index += 1) {
    const start = edges[index];
    const end = edges[index + 1];
    if (end - start >= 24) spans.push([start, end]);
  }
  const kinds = await Promise.all(spans.map((span) => columnLength(canvas, span, lines, recognizeWords)));
  const eastIndex = kinds.findIndex((length) => length === 9);
  const northIndex = kinds.findIndex((length) => length === 10);
  if (eastIndex < 0 || northIndex < 0) return null;
  const east = spans[eastIndex];
  const north = spans[northIndex];
  const distance = eastIndex > 0 ? spans[eastIndex - 1] : undefined;
  const station = spans.find((_, index) => kinds[index] >= 7 && kinds[index] <= 8) ?? spans[0];
  return cellsOfPair(canvas, east, north, distance, station, lines, recognizeWords);
}

async function columnLength(
  canvas: HTMLCanvasElement,
  span: Span,
  lines: number[],
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
): Promise<number> {
  const lengths: number[] = [];
  for (const index of [2, 5, 9]) {
    if (index >= lines.length - 1) continue;
    const digits = await cellDigits(canvas, span[0], lines[index], span[1], lines[index + 1], recognizeWords);
    if (digits[0]) lengths.push(digits[0].length);
  }
  if (!lengths.length) return 0;
  lengths.sort((a, b) => a - b);
  return lengths[Math.floor(lengths.length / 2)];
}

async function cellsOfPair(
  canvas: HTMLCanvasElement,
  east: Span,
  north: Span,
  distance: Span | undefined,
  station: Span,
  lines: number[],
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
): Promise<{ rows: PlacedPair[]; labels: string[] | null }> {
  const gaps: CellRow[] = [];
  const distanceValues: Array<{ y: number; values: number[] }> = [];
  for (let index = 0; index < lines.length - 1; index += 1) {
    const y0 = lines[index];
    const y1 = lines[index + 1];
    if (y1 - y0 < 12) continue;
    const eastDigits = (await cellDigits(canvas, east[0], y0, east[1], y1, recognizeWords)).filter((digits) => digits.length === 9);
    const northDigits = (await cellDigits(canvas, north[0], y0, north[1], y1, recognizeWords)).filter((digits) => digits.length === 10);
    if (!eastDigits.length || !northDigits.length) continue;
    const y = (y0 + y1) / 2;
    gaps.push({ y, x: fromDigits(voteDigits(eastDigits)), yNorth: fromDigits(voteDigits(northDigits)), eastDigits, northDigits });
    if (distance) {
      const digits = (await cellDigits(canvas, distance[0], y0, distance[1], y1, recognizeWords)).filter((item) => item.length >= 4 && item.length <= 6);
      const value = digits.map((item) => fromDigits(item)).find((item) => item > 0.05 && item < 500);
      if (value != null) distanceValues.push({ y, values: [value] });
    }
  }
  const plain = gaps.map((gap) => ({ x: gap.x, y: gap.yNorth, yPos: gap.y }));
  let rows = placeRows(
    plain.map((point) => ({ y: point.yPos, h: 20, value: point.x, decimals: 3, alts: [] })),
    plain.map((point) => ({ y: point.yPos, h: 20, value: point.y, decimals: 3, alts: [] })),
  );
  if (rows.length < 3) return { rows, labels: null };
  if (distanceValues.length >= 3) {
    const repair = repairWithDistances(rows, distanceValues);
    rows = rows.map((point, index) => ({ ...point, x: repair.points[index]?.x ?? point.x, y: repair.points[index]?.y ?? point.y }));
  }
  const labels = await stationColumn(canvas, station[0], station[1], lines, rows, recognizeWords);
  return { rows, labels };
}

async function stationColumn(
  canvas: HTMLCanvasElement,
  x0: number,
  x1: number,
  lines: number[],
  rows: PlacedPair[],
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
): Promise<string[] | null> {
  if (x1 - x0 < 12) return null;
  const labels: string[] = [];
  for (const row of rows) {
    const line = lines.find((value, index) => index < lines.length - 1 && value <= row.yPos && lines[index + 1] >= row.yPos);
    const next = line == null ? undefined : lines[lines.indexOf(line) + 1];
    if (line == null || next == null) return null;
    const cell = crop(canvas, x0, line + 1, x1, next - 1);
    if (!cell) return null;
    const words = await recognizeWords(enlarge(contrastCanvas(cell), 4), false);
    const text = words.map((word) => word.text).join(' ');
    const station = text.match(/(\d{3,5})/);
    if (!station) return null;
    labels.push(station[1]);
  }
  return labels.length === rows.length ? labels : null;
}

export async function readConstructionTable(
  source: HTMLCanvasElement,
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
  pageWords: BoxWord[] | (() => Promise<BoxWord[]>) = [],
  detail?: Detail,
  headerWords: BoxWord[] = [],
): Promise<string> {
  const detected = await readDetectedTable(source, recognizeWords, pageWords, detail);
  if (detected) return detected;
  if (detail && headerWords.length) return readUnderHeading(source, headerWords, recognizeWords, detail);
  return '';
}

async function readDetectedTable(
  source: HTMLCanvasElement,
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
  pageWords: BoxWord[] | (() => Promise<BoxWord[]>),
  detail?: Detail,
): Promise<string> {
  const view = grayOf(source);
  if (!view) return '';
  const ruled = findCoordColumns(view.gray, view.width, view.height);
  const printed = ruled ? null : findColumnsByWords(typeof pageWords === 'function' ? await pageWords() : pageWords);
  const columns: Columns | null = ruled ?? printed;
  if (!columns) return '';
  const format = (points: Array<{ x: number; y: number }>) => {
    const lines = points.map((point, index) => `${index + 1} ${point.x.toFixed(3)} ${point.y.toFixed(3)}`);
    return `TABLA\n${lines.join('\n')}\nFIN TABLA`;
  };
  if (detail) {
    const sharp = await readFromOriginal(source, columns, !!ruled, recognizeWords, detail).catch(() => null);
    if (sharp && sharp.length >= 3) return format(sharp);
  }
  // No original to cut from: read the page-read pixels, enlarged. Small type needs more than the 2× of a ruled table.
  const factor = ruled ? 2 : 3;
  const inset = ruled ? 8 : 6;
  const top = Math.max(0, columns.top);
  const bottom = Math.min(source.height, columns.bottom);
  const grow = ruled ? -inset : inset;
  const eastCanvas = crop(source, columns.east[0] - grow, top, columns.east[1] + grow, bottom);
  const northCanvas = crop(source, columns.north[0] - grow, top, columns.north[1] + grow, bottom);
  if (!eastCanvas || !northCanvas) return '';
  // One worker: a parallel recognize drops words. The enlarged pass recovers the smaller last row.
  const eastWords = await recognizeWords(eastCanvas);
  const eastLarge = downscale(await recognizeWords(enlarge(eastCanvas, factor), false), factor);
  const northWords = await recognizeWords(northCanvas);
  const northLarge = downscale(await recognizeWords(enlarge(northCanvas, factor), false), factor);
  const placed: PlacedPair[] = placeColumnReads(eastWords, eastLarge, northWords, northLarge);
  if (placed.length < 3) return '';
  let points: Array<{ x: number; y: number }> = placed;
  if (columns.distance) {
    const distanceCanvas = crop(source, columns.distance[0] - inset, top, columns.distance[1] + inset, bottom);
    if (distanceCanvas) {
      const native = await recognizeWords(distanceCanvas);
      const large = downscale(await recognizeWords(enlarge(distanceCanvas, factor), false), factor);
      points = repairWithDistances(placed, distanceRows(native, large)).points;
    }
  }
  return format(points);
}
