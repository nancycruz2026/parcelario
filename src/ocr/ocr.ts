import { createWorker, PSM, type Worker as TesseractWorker } from 'tesseract.js';
import { publicUrl } from '../lib/publicUrl';
import type { BoxWord } from '../lib/coordRows';
import type { DetailSource } from './detail';
import { readConstructionTable } from './table';

let workerPromise: Promise<TesseractWorker> | null = null;
let progressListener: (progress: number) => void = () => {};

function simdSupported(): boolean {
  try {
    return WebAssembly.validate(
      Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11),
    );
  } catch {
    return false;
  }
}

async function getWorker(): Promise<TesseractWorker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      try {
        if (!simdSupported()) {
          throw new Error('Este teléfono no puede correr el reconocimiento de texto. Captura los datos a mano o sube un PDF con texto.');
        }
        const worker = await createWorker('spa+eng', 1, {
          workerPath: publicUrl('vendor/tesseract/worker.min.js'),
          corePath: publicUrl('vendor/tesseract/tesseract-core-simd-lstm.wasm.js'),
          langPath: publicUrl('tessdata'),
          workerBlobURL: true,
          gzip: false,
          logger: (message) => {
            if (message.status === 'recognizing text') progressListener(message.progress);
          },
        });
        // One block keeps a table row (distance, east, north) on the same line.
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
          preserve_interword_spaces: '1',
          user_defined_dpi: '300',
        });
        return worker;
      } catch (error) {
        workerPromise = null;
        console.error(error);
        if (error instanceof Error && error.message.startsWith('Este teléfono')) throw error;
        throw new Error(
          'No pude preparar el reconocimiento en español. Conéctate a internet la primera vez y vuelve a intentar.',
        );
      }
    })();
  }
  return workerPromise;
}

function looksLikeTable(text: string): boolean {
  if (/cuadro|construcci|distancia|\beste\b|\bnorte\b|coordenad/i.test(text)) return true;
  return (text.match(/\d{5,}/g) ?? []).length >= 4;
}

/** Degrees the page was straightened by, so a crop of the original can be straightened the same way. */
const straightenedBy = new WeakMap<HTMLCanvasElement, number>();

export type RecognizeOptions = {
  /** Draws a part of the original page at full resolution; small tables are read from it. */
  detail?: DetailSource;
};

export async function recognizeCanvas(
  canvas: HTMLCanvasElement,
  progress?: (value: number) => void,
  options: RecognizeOptions = {},
): Promise<string> {
  progressListener = progress ?? (() => {});
  try {
    const worker = await getWorker();
    const prepared = prepareOcrCanvas(canvas);
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      tessedit_char_whitelist: '',
      preserve_interword_spaces: '1',
    });
    const block = await worker.recognize(prepared);
    progressListener(0.35);
    const prose = block.data.text || '';
    const headerWords: BoxWord[] = (block.data.words ?? []).map((word) => ({
      text: word.text,
      x0: word.bbox.x0,
      y0: word.bbox.y0,
      x1: word.bbox.x1,
      y1: word.bbox.y1,
    }));
    let sparseText = '';
    // Only needed when the table has no usable ruling: a sparse read of the page finds its numbers.
    const loadPageWords = async (): Promise<BoxWord[]> => {
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SPARSE_TEXT,
        tessedit_char_whitelist: '',
        preserve_interword_spaces: '1',
      });
      const sparse = await worker.recognize(prepared);
      sparseText = sparse.data.text || '';
      return (sparse.data.words ?? []).map((word) => ({
        text: word.text,
        x0: word.bbox.x0,
        y0: word.bbox.y0,
        x1: word.bbox.x1,
        y1: word.bbox.y1,
      }));
    };
    const detail = options.detail ? { render: options.detail, angle: straightenedBy.get(prepared) ?? 0 } : undefined;
    const tableText = await readConstructionTable(prepared, recognizeColumn, looksLikeTable(prose) ? loadPageWords : [], detail, headerWords);
    if (tableText) {
      progressListener(1);
      return `${prose}\n${sparseText}\n${tableText}`;
    }
    const binary = binarizeCanvas(prepared);
    const table = looksLikeTable(prose);
    await worker.setParameters({
      tessedit_pageseg_mode: table ? PSM.SINGLE_COLUMN : PSM.SPARSE_TEXT,
      preserve_interword_spaces: '1',
    });
    const second = await worker.recognize(table ? prepared : binary);
    progressListener(0.75);
    let third = '';
    if (table) {
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, preserve_interword_spaces: '1' });
      third = (await worker.recognize(binary)).data.text || '';
    }
    progressListener(1);
    return [prose, sparseText, second.data.text || '', third].filter((part) => part.trim()).join('\n');
  } finally {
    progressListener = () => {};
  }
}

async function recognizeColumn(canvas: HTMLCanvasElement, whitelist = true): Promise<BoxWord[]> {
  const worker = await getWorker();
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    tessedit_char_whitelist: whitelist ? '0123456789.,' : '',
  });
  try {
    const result = await worker.recognize(canvas);
    const words = result.data.words ?? [];
    return words
      .filter((word) => /\d/.test(word.text))
      .map((word) => ({
        text: word.text,
        x0: word.bbox.x0,
        y0: word.bbox.y0,
        x1: word.bbox.x1,
        y1: word.bbox.y1,
      }));
  } finally {
    await worker.setParameters({ tessedit_char_whitelist: '' });
  }
}

function binarizeCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return source;
  ctx.drawImage(source, 0, 0);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const gray = new Uint8ClampedArray(canvas.width * canvas.height);
  const data = image.data;
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) gray[p] = data[i];
  const threshold = otsu(gray);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const value = gray[p] > threshold ? 255 : 0;
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function grayscaleOf(source: HTMLCanvasElement): { canvas: HTMLCanvasElement; gray: Uint8ClampedArray; width: number; height: number } {
  const scale = source.width < 1700 ? Math.min(2, 2200 / source.width) : Math.min(1, 3600 / source.width);
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No pude preparar la imagen.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  const image = ctx.getImageData(0, 0, width, height);
  const gray = new Uint8ClampedArray(width * height);
  const data = image.data;
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const value = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    gray[p] = value;
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
  }
  ctx.putImageData(image, 0, 0);
  return { canvas, gray, width, height };
}

function otsu(gray: Uint8ClampedArray): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i += 1) hist[gray[i]] += 1;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i += 1) sum += i * hist[i];
  let sumB = 0;
  let weightB = 0;
  let best = 0;
  let threshold = 140;
  for (let i = 0; i < 256; i += 1) {
    weightB += hist[i];
    if (!weightB) continue;
    const weightF = total - weightB;
    if (!weightF) break;
    sumB += i * hist[i];
    const meanB = sumB / weightB;
    const meanF = (sum - sumB) / weightF;
    const between = weightB * weightF * (meanB - meanF) * (meanB - meanF);
    if (between > best) {
      best = between;
      threshold = i;
    }
  }
  return threshold;
}

function deskewScore(gray: Uint8ClampedArray, width: number, height: number, threshold: number, deg: number): number {
  const step = Math.max(1, Math.floor(width / 360));
  const rad = (deg * Math.PI) / 180;
  const sin = Math.sin(rad);
  const cos = Math.cos(rad);
  const cx = width / 2;
  const cy = height / 2;
  const rows = new Uint32Array(height);
  for (let y = 0; y < height; y += step) {
    const row = y * width;
    for (let x = 0; x < width; x += step) {
      if (gray[row + x] > threshold) continue;
      const yr = (x - cx) * sin + (y - cy) * cos + cy;
      const yi = Math.round(yr);
      if (yi >= 0 && yi < height) rows[yi] += 1;
    }
  }
  let score = 0;
  for (let i = 0; i < height; i += step) score += rows[i] * rows[i];
  return score;
}

function deskewDegrees(gray: Uint8ClampedArray, width: number, height: number, threshold: number): number {
  let best = 0;
  let bestScore = -1;
  for (let deg = -6; deg <= 6; deg += 0.5) {
    const score = deskewScore(gray, width, height, threshold, deg);
    if (score > bestScore) {
      bestScore = score;
      best = deg;
    }
  }
  return Math.abs(best) < 0.4 ? 0 : best;
}

/** Grayscale, about 2× on a phone photo, mild contrast. A hard threshold wipes the gray type on these scans. */
export function prepareOcrCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const { canvas, gray, width, height } = grayscaleOf(source);
  const threshold = otsu(gray);
  const straight = deskewScore(gray, width, height, threshold, 0);
  const angle = deskewDegrees(gray, width, height, threshold);
  const tilted = angle === 0 ? straight : deskewScore(gray, width, height, threshold, angle);
  const useAngle = tilted > straight * 1.12 ? angle : 0;
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  straightenedBy.set(out, useAngle);
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate((-useAngle * Math.PI) / 180);
  ctx.drawImage(canvas, -width / 2, -height / 2);
  ctx.restore();
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const samples: number[] = [];
  for (let i = 0; i < data.length; i += 16) samples.push(data[i]);
  samples.sort((a, b) => a - b);
  const low = samples[Math.floor(samples.length * 0.05)] ?? 0;
  const high = samples[Math.floor(samples.length * 0.95)] ?? 255;
  const span = Math.max(1, high - low);
  for (let i = 0; i < data.length; i += 4) {
    const value = Math.max(0, Math.min(255, ((data[i] - low) / span) * 255));
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
  }
  ctx.putImageData(image, 0, 0);
  return out;
}

export async function fileToCanvas(file: Blob, maxSide = 3400): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('No pude abrir esa imagen. Si es HEIC, expórtala como JPEG o como PDF.');
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No pude preparar la imagen.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}
