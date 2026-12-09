import { columnValues, pairVotedReads, type BoxWord } from '../lib/coordRows';
import { findCoordColumnCandidates, type CoordColumns } from '../lib/tableGrid';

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

function enlarge(source: HTMLCanvasElement, zoom: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = source.width * zoom;
  canvas.height = source.height * zoom;
  const ctx = canvas.getContext('2d');
  if (!ctx) return source;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function downscale(words: BoxWord[], zoom: number): BoxWord[] {
  return words.map((word) => ({
    text: word.text,
    x0: word.x0 / zoom,
    y0: word.y0 / zoom,
    x1: word.x1 / zoom,
    y1: word.y1 / zoom,
  }));
}

export async function readConstructionTable(
  source: HTMLCanvasElement,
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
  plain: HTMLCanvasElement = source,
): Promise<string> {
  const view = grayOf(source);
  if (!view) return '';
  const attempts = plain === source ? [source] : [plain, source];
  for (const columns of findCoordColumnCandidates(view.gray, view.width, view.height)) {
    for (const page of attempts) {
      const text = await readColumns(page, columns, recognizeWords);
      if (text) return text;
    }
  }
  return '';
}

async function readColumns(
  page: HTMLCanvasElement,
  columns: CoordColumns,
  recognizeWords: (canvas: HTMLCanvasElement, whitelist?: boolean) => Promise<BoxWord[]>,
): Promise<string> {
  const inset = 8;
  const eastCanvas = crop(page, columns.east[0] + inset, columns.top, columns.east[1] - inset, columns.bottom);
  const northCanvas = crop(page, columns.north[0] + inset, columns.top, columns.north[1] - inset, columns.bottom);
  if (!eastCanvas || !northCanvas) return '';
  // One worker: a parallel recognize drops words. The 2× pass recovers the smaller last row.
  const eastWords = await recognizeWords(eastCanvas);
  // Neighbouring columns (distance, convergence, scale) look alike. Only an East column holds several UTM easting values.
  const eastValues = columnValues(eastWords, 'east').filter((row) => row.value >= 300_000 && row.value <= 450_000);
  if (eastValues.length < 3) return '';
  const read = async (canvas: HTMLCanvasElement): Promise<BoxWord[][]> => {
    const x4 = downscale(await recognizeWords(enlarge(canvas, 4), false), 4);
    const x2 = downscale(await recognizeWords(enlarge(canvas, 2), false), 2);
    return [x4, x2];
  };
  const eastReads = [...(await read(eastCanvas)), eastWords];
  const northNative = await recognizeWords(northCanvas);
  const northReads = [...(await read(northCanvas)), northNative];
  const pairs = pairVotedReads(eastReads, northReads);
  if (pairs.length < 3) return '';
  const lines = pairs.map((point, index) => `${index + 1} ${point.x.toFixed(3)} ${point.y.toFixed(3)}`);
  return `TABLA\n${lines.join('\n')}\nFIN TABLA`;
}
