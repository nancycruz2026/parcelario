import type { PDFPageProxy } from 'pdfjs-dist';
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

async function renderPage(page: PDFPageProxy): Promise<HTMLCanvasElement> {
  let viewport = page.getViewport({ scale: 2 });
  const maxPixels = 2_400_000;
  const area = viewport.width * viewport.height;
  if (area > maxPixels) viewport = page.getViewport({ scale: 2 * Math.sqrt(maxPixels / area) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No pude preparar la página para leerla.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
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
    report(`Página ${pageNumber} de ${total}…`);
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = layoutTextItems(piecesFromItems(content.items));
    const letters = text.replace(/[^0-9A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
    if (letters.length >= 20) {
      pages.push({ page: pageNumber, kind: 'texto', chars: letters.length });
      chunks.push(text);
      report(`Página ${pageNumber} de ${total}: texto del PDF`);
      continue;
    }
    report(`Página ${pageNumber} de ${total}: preparando la imagen…`);
    const canvas = await renderPage(page);
    const { recognizeCanvas } = await import('./ocr');
    const ocrText = await recognizeCanvas(canvas, (progress) => {
      report(`Página ${pageNumber} de ${total}: leyendo ${Math.round(progress * 100)} %`);
    });
    pages.push({ page: pageNumber, kind: 'ocr', chars: ocrText.replace(/\s/g, '').length });
    chunks.push(ocrText);
    report(`Página ${pageNumber} de ${total}: lista`);
  }

  return {
    text: chunks.join('\n\n'),
    pages,
    truncated: doc.numPages > MAX_PAGES,
    pageCount: doc.numPages,
  };
}
