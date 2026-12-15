import type { PDFPageProxy } from 'pdfjs-dist';
import { fittedSize, pixelScale } from '../lib/pagePixels';
import { detailFromImage, type DetailSource } from './detail';
import { publicUrl } from '../lib/publicUrl';
import type { PageReport } from '../types';
import { layoutTextItems, type TextPiece } from './layout';

export type PdfRead = {
  text: string;
  pages: PageReport[];
  truncated: boolean;
  pageCount: number;
};

const MAX_PAGES = 8;

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

function loadPdfjs(): Promise<typeof import('pdfjs-dist')> {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist').then((mod) => {
      mod.GlobalWorkerOptions.workerSrc = publicUrl('vendor/pdfjs/pdf.worker.min.js');
      return mod;
    });
  }
  return pdfjsPromise;
}

function piecesFromItems(items: unknown[]): TextPiece[] {
  const pieces: TextPiece[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object' || !('str' in item)) continue;
    const textItem = item as { str: string; transform: number[]; height?: number };
    pieces.push({
      str: textItem.str,
      x: textItem.transform[4] ?? 0,
      y: textItem.transform[5] ?? 0,
      h: textItem.height || 8,
    });
  }
  return pieces;
}

const MAX_PIXELS = 12_000_000;
const PAINT_IMAGE = 85;
const PAINT_INLINE_IMAGE = 86;
const PAINT_IMAGE_REPEAT = 88;

function drawFitted(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const fitted = fittedSize(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = fitted.width;
  canvas.height = fitted.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No pude preparar la página para leerla.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

type StoredImage = {
  width?: number;
  height?: number;
  bitmap?: CanvasImageSource;
  data?: Uint8ClampedArray;
};

type ObjectBag = {
  has(id: string): boolean;
  get(id: string): unknown;
  get(id: string, callback: (data: unknown) => void): null;
};

/** A CamScanner page is one JPEG the size of the photo. Re-rendering that page at 2× blows the canvas limit. */
type RenderedPage = { canvas: HTMLCanvasElement; detail: DetailSource };

async function singleImageCanvas(page: PDFPageProxy): Promise<RenderedPage | null> {
  const ops = await page.getOperatorList();
  const names: string[] = [];
  let inline = 0;
  for (let i = 0; i < ops.fnArray.length; i += 1) {
    const fn = ops.fnArray[i];
    if (fn === PAINT_INLINE_IMAGE) inline += 1;
    if (fn !== PAINT_IMAGE && fn !== PAINT_IMAGE_REPEAT) continue;
    const name = ops.argsArray[i]?.[0];
    if (typeof name === 'string') names.push(name);
  }
  if (inline > 0 || names.length !== 1) return null;
  const bag = (page as PDFPageProxy & { objs: ObjectBag }).objs;
  const record = await new Promise<StoredImage | null>((resolve) => {
    const finish = (data: unknown) => resolve(data && typeof data === 'object' ? (data as StoredImage) : null);
    try {
      if (bag.has(names[0])) {
        finish(bag.get(names[0]));
        return;
      }
    } catch {
      // The image is still decoding.
    }
    const timer = setTimeout(() => resolve(null), 4000);
    bag.get(names[0], (data: unknown) => {
      clearTimeout(timer);
      finish(data);
    });
  });
  if (!record?.width || !record.height) return null;
  if (record.bitmap) {
    return { canvas: drawFitted(record.bitmap, record.width, record.height), detail: detailFromImage(record.bitmap, record.width, record.height) };
  }
  if (record.data && record.width * record.height <= MAX_PIXELS && record.data.length >= record.width * record.height * 4) {
    const full = document.createElement('canvas');
    full.width = record.width;
    full.height = record.height;
    const ctx = full.getContext('2d');
    if (!ctx) return null;
    const pixels = new Uint8ClampedArray(record.width * record.height * 4);
    pixels.set(record.data.subarray(0, pixels.length));
    ctx.putImageData(new ImageData(pixels, record.width, record.height), 0, 0);
    return { canvas: drawFitted(full, record.width, record.height), detail: detailFromImage(full, record.width, record.height) };
  }
  return null;
}

async function renderPage(page: PDFPageProxy): Promise<RenderedPage> {
  const extracted = await singleImageCanvas(page).catch(() => null);
  if (extracted && extracted.canvas.width > 1 && extracted.canvas.height > 1) return extracted;
  const unit = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: pixelScale(unit.width, unit.height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No pude preparar la página para leerla.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  // A part of the page drawn again, larger, for a table whose digits are too small at the size used to read the page.
  const detail: DetailSource = async (rect, outWidth) => {
    const widthUnits = (rect.x1 - rect.x0) * unit.width;
    const heightUnits = (rect.y1 - rect.y0) * unit.height;
    if (widthUnits < 2 || heightUnits < 2) return null;
    const scale = Math.min(outWidth / widthUnits, 4200 / widthUnits, 4200 / heightUnits);
    const zoomed = page.getViewport({ scale });
    const part = document.createElement('canvas');
    part.width = Math.max(1, Math.ceil(widthUnits * scale));
    part.height = Math.max(1, Math.ceil(heightUnits * scale));
    const partCtx = part.getContext('2d', { willReadFrequently: true });
    if (!partCtx) return null;
    partCtx.fillStyle = '#ffffff';
    partCtx.fillRect(0, 0, part.width, part.height);
    await page.render({
      canvasContext: partCtx,
      viewport: zoomed,
      transform: [1, 0, 0, 1, -rect.x0 * zoomed.width, -rect.y0 * zoomed.height],
    }).promise;
    return part;
  };
  return { canvas, detail };
}

function pageHasText(text: string): boolean {
  const letters = text.replace(/[^0-9A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
  // CamScanner stores only the page number ("1", "2") in the text layer.
  if (letters.length < 50) return false;
  return /parcela|superficie|certificado|t[ií]tulo/i.test(text);
}

export type PdfProgress = {
  message: string;
  pages: PageReport[];
};

export async function readPdf(file: Blob, onProgress?: (update: PdfProgress) => void): Promise<PdfRead> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data,
      cMapUrl: publicUrl('vendor/pdfjs/cmaps/'),
      cMapPacked: true,
      standardFontDataUrl: publicUrl('vendor/pdfjs/standard_fonts/'),
    }).promise;
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/password/i.test(message)) {
      throw new Error('Ese PDF tiene contraseña. Quítasela y vuelve a subirlo.');
    }
    throw new Error('No pude abrir ese PDF. Revisa que el archivo no esté dañado.');
  }

  const total = Math.min(doc.numPages, MAX_PAGES);
  const pages: PageReport[] = [];
  const chunks: string[] = [];
  const report = (message: string) => onProgress?.({ message, pages: [...pages] });
  for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
    report(`Leyendo página ${pageNumber} de ${total}…`);
    try {
      const page = await doc.getPage(pageNumber);
      let embedded = '';
      try {
        const content = await page.getTextContent();
        embedded = layoutTextItems(piecesFromItems(content.items));
      } catch {
        embedded = '';
      }
      if (pageHasText(embedded)) {
        pages.push({ page: pageNumber, kind: 'texto', chars: embedded.replace(/\s/g, '').length });
        chunks.push(embedded);
        report(`Leyendo página ${pageNumber} de ${total}… texto del PDF`);
        continue;
      }
      const { canvas, detail } = await renderPage(page);
      const { recognizeCanvas } = await import('./ocr');
      const ocrText = await recognizeCanvas(
        canvas,
        (progress) => {
          report(`Leyendo página ${pageNumber} de ${total}… ${Math.round(progress * 100)} %`);
        },
        { detail },
      );
      const combined = [embedded.trim(), ocrText.trim()].filter(Boolean).join('\n');
      pages.push({ page: pageNumber, kind: 'ocr', chars: combined.replace(/\s/g, '').length });
      chunks.push(combined);
      if (!combined.trim()) {
        report(`Leyendo página ${pageNumber} de ${total}… no encontré texto`);
      }
    } catch (error) {
      console.error(error);
      if (error instanceof Error && /reconocimiento|idioma|teléfono/i.test(error.message)) throw error;
      pages.push({ page: pageNumber, kind: 'ocr', chars: 0 });
      const detail = error instanceof Error && error.message.startsWith('No ') ? error.message : 'No pude leer esta página.';
      chunks.push('');
      report(`${detail} Sigo con la página ${Math.min(pageNumber + 1, total)} de ${total}.`);
    }
  }

  if (!chunks.some((chunk) => chunk.trim())) {
    throw new Error('No pude leer el texto de ese PDF. Prueba de nuevo con internet o agrega fotos de las páginas.');
  }

  return {
    text: chunks.join('\n\n'),
    pages,
    truncated: doc.numPages > MAX_PAGES,
    pageCount: doc.numPages,
  };
}
