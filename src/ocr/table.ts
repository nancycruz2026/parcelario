import { findConstructionGrid } from '../lib/tableGrid';
import { correctQueretaro, readCell, type UtmPair } from '../lib/utmFix';

function grayOf(source: HTMLCanvasElement): { gray: Uint8Array; width: number; height: number } | null {
  const ctx = source.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const image = ctx.getImageData(0, 0, source.width, source.height);
  const gray = new Uint8Array(source.width * source.height);
  for (let i = 0, p = 0; i < image.data.length; i += 4, p += 1) gray[p] = image.data[i];
  return { gray, width: source.width, height: source.height };
}

function cellImage(source: HTMLCanvasElement, x0: number, y0: number, x1: number, y1: number): HTMLCanvasElement | null {
  const width = Math.max(1, x1 - x0);
  const height = Math.max(1, y1 - y0);
  const scale = Math.min(5, Math.max(2, 90 / height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(source, x0, y0, width, height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Crop the ruled coordinate table, read each east/north cell, and correct Querétaro outliers. */
export async function readConstructionTable(
  source: HTMLCanvasElement,
  recognizeDigits: (canvas: HTMLCanvasElement) => Promise<string>,
): Promise<string> {
  const view = grayOf(source);
  if (!view) return '';
  const grid = findConstructionGrid(view.gray, view.width, view.height);
  if (!grid) return '';
  const pairs: UtmPair[] = [];
  for (const [top, bottom] of grid.rows) {
    const eastCanvas = cellImage(source, grid.east[0] + 3, top + 2, grid.east[1] - 2, bottom - 2);
    const northCanvas = cellImage(source, grid.north[0] + 3, top + 2, grid.north[1] - 2, bottom - 2);
    if (!eastCanvas || !northCanvas) continue;
    const east = readCell(await recognizeDigits(eastCanvas), 'east');
    const north = readCell(await recognizeDigits(northCanvas), 'north');
    if (east == null || north == null) continue;
    pairs.push({ x: east, y: north });
  }
  const corrected = correctQueretaro(pairs);
  if (corrected.length < 3) return '';
  const lines = corrected.map((point) => `${point.x.toFixed(3)} ${point.y.toFixed(3)}`);
  return `TABLA\n${lines.join('\n')}\nFIN TABLA`;
}
