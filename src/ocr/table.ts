import { voteColumn } from '../lib/columnVote';
import { placeColumnReads, placeRows, type BoxWord, type PlacedPair } from '../lib/coordRows';
import { distanceRows, repairWithDistances } from '../lib/distanceRepair';
import { findCoordColumns, type CoordColumns } from '../lib/tableGrid';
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
): Promise<BoxWord[][]> {
  if (!canvas) return [];
  const reads: BoxWord[][] = [];
  for (const factor of SCALES) {
    const words = await recognizeWords(factor === 1 ? canvas : enlarge(canvas, factor));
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
export async function readConstructionTable(
  source: HTMLCanvasElement,
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
  pageWords: BoxWord[] | (() => Promise<BoxWord[]>) = [],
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
