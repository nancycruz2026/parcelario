import { pairColumnReads, type BoxWord } from '../lib/coordRows';
import { findCoordColumns } from '../lib/tableGrid';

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

function enlarge(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = source.width * 2;
  canvas.height = source.height * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return source;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function downscale(words: BoxWord[]): BoxWord[] {
  return words.map((word) => ({
    text: word.text,
    x0: word.x0 / 2,
    y0: word.y0 / 2,
    x1: word.x1 / 2,
    y1: word.y1 / 2,
  }));
}

export async function readConstructionTable(
  source: HTMLCanvasElement,
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
): Promise<string> {
  const view = grayOf(source);
  if (!view) return '';
  const columns = findCoordColumns(view.gray, view.width, view.height);
  if (!columns) return '';
  const inset = 8;
  const eastCanvas = crop(source, columns.east[0] + inset, columns.top, columns.east[1] - inset, columns.bottom);
  const northCanvas = crop(source, columns.north[0] + inset, columns.top, columns.north[1] - inset, columns.bottom);
  if (!eastCanvas || !northCanvas) return '';
  // One worker: a parallel recognize drops words. The 2× pass recovers the smaller last row.
  const eastWords = await recognizeWords(eastCanvas);
  const eastLarge = downscale(await recognizeWords(enlarge(eastCanvas), false));
  const northWords = await recognizeWords(northCanvas);
  const northLarge = downscale(await recognizeWords(enlarge(northCanvas), false));
  const pairs = pairColumnReads(eastWords, eastLarge, northWords, northLarge);
  if (pairs.length < 3) return '';
  const lines = pairs.map((point, index) => `${index + 1} ${point.x.toFixed(3)} ${point.y.toFixed(3)}`);
  return `TABLA\n${lines.join('\n')}\nFIN TABLA`;
}
