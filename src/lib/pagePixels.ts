/** Long side aimed at OCR. A letter page is near 300 dpi; a full-bleed photo is scaled down. */
const LONG_SIDE = 3200;
const MAX_PIXELS = 12_000_000;

/** Scale that keeps the long side near 3200 px and the canvas under 12 megapixels. */
export function pixelScale(width: number, height: number): number {
  const long = Math.max(width, height, 1);
  let scale = LONG_SIDE / long;
  if (scale > 4) scale = 4;
  const pixels = width * scale * height * scale;
  if (pixels > MAX_PIXELS) scale *= Math.sqrt(MAX_PIXELS / pixels);
  return scale;
}

export function fittedSize(width: number, height: number): { width: number; height: number; scale: number } {
  const scale = pixelScale(width, height);
  return {
    scale,
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
