/** A part of the upright page, as fractions of its width and height. */
export type DetailRect = { x0: number; y0: number; x1: number; y1: number };

/** Draws a part of the original page at the width asked for, or null when it cannot. */
export type DetailSource = (rect: DetailRect, outWidth: number) => Promise<HTMLCanvasElement | null>;

const MAX_SIDE = 4200;

/** A part of an image already in memory, drawn from its own pixels instead of the shrunk copy used for the page read. */
export function detailFromImage(image: CanvasImageSource, width: number, height: number): DetailSource {
  return async (rect, outWidth) => {
    const sx = Math.max(0, rect.x0 * width);
    const sy = Math.max(0, rect.y0 * height);
    const sw = Math.min(width - sx, (rect.x1 - rect.x0) * width);
    const sh = Math.min(height - sy, (rect.y1 - rect.y0) * height);
    if (sw < 4 || sh < 4) return null;
    const scale = Math.min(outWidth / sw, MAX_SIDE / sw, MAX_SIDE / sh);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas;
  };
}

/** The photo file, decoded again only when a table needs its full resolution. */
export function detailFromFile(file: Blob): DetailSource {
  return async (rect, outWidth) => {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      return null;
    }
    try {
      return await detailFromImage(bitmap, bitmap.width, bitmap.height)(rect, outWidth);
    } finally {
      bitmap.close();
    }
  };
}
