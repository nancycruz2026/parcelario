import { publicUrl } from '../lib/publicUrl';

type TesseractWorker = import('tesseract.js').Worker;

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
        const { createWorker } = await import('tesseract.js');
        return await createWorker('spa', 1, {
          workerPath: publicUrl('vendor/tesseract/worker.min.js'),
          corePath: publicUrl('vendor/tesseract/tesseract-core-simd-lstm.wasm.js'),
          langPath: publicUrl('tessdata'),
          workerBlobURL: false,
          gzip: false,
          logger: (message) => {
            if (message.status === 'recognizing text') progressListener(message.progress);
          },
        });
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

export async function recognizeCanvas(canvas: HTMLCanvasElement, progress?: (value: number) => void): Promise<string> {
  progressListener = progress ?? (() => {});
  try {
    const worker = await getWorker();
    const result = await worker.recognize(canvas);
    return result.data.text || '';
  } finally {
    progressListener = () => {};
  }
}

export async function fileToCanvas(file: Blob, maxSide = 2200): Promise<HTMLCanvasElement> {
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
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const contrast = 1.2;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const value = Math.max(0, Math.min(255, (gray - 128) * contrast + 128));
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
