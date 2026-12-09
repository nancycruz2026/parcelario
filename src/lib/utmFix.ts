/** Querétaro sits in UTM zone 14: easting near 350 km, northing near 2.28 million. */
const X_MIN = 300_000;
const X_MAX = 450_000;
const Y_MIN = 2_200_000;
const Y_MAX = 2_400_000;

export type UtmPair = { x: number; y: number };

function inX(value: number): boolean {
  return value >= X_MIN && value <= X_MAX;
}

function inY(value: number): boolean {
  return value >= Y_MIN && value <= Y_MAX;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function decimalPlaces(value: number): number {
  const text = value.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
}

/** Every number a messy OCR token might be: with its commas, as 6+decimals, or as 7+decimals. */
export function interpretations(token: string): number[] {
  const out: number[] = [];
  const noThousands = token.replace(/,(?=\d{3}(?:\D|$))/g, '').replace(/\s+/g, '');
  const direct = Number(noThousands);
  if (Number.isFinite(direct)) out.push(direct);
  const digits = token.replace(/\D/g, '');
  if (digits.length >= 8 && digits.length <= 12) {
    out.push(Number(`${digits.slice(0, 6)}.${digits.slice(6)}`));
    out.push(Number(`${digits.slice(0, 7)}.${digits.slice(7)}`));
    const rest6 = digits.slice(6);
    if (rest6.length >= 4 && rest6.includes('0')) {
      out.push(Number(`${digits.slice(0, 6)}.${rest6.replace('0', '')}`));
    }
  }
  return out.filter((value) => Number.isFinite(value));
}

export function readCell(token: string, kind: 'east' | 'north', loose = false): number | undefined {
  const ok = kind === 'east' ? inX : inY;
  const values = interpretations(token);
  let accepted = values.filter(ok);
  // A blurry scan often loses the leading 2 of 2,287,xxx. Only when nothing else fits.
  if (!accepted.length && kind === 'north' && token.replace(/\D/g, '').length <= 9) {
    accepted = values.filter((value) => value >= Y_MIN - 2_000_000 && value <= Y_MAX - 2_000_000).map((value) => value + 2_000_000);
  }
  const wider = loose
    ? values.filter((value) => (kind === 'east' ? value >= 100_000 && value <= 900_000 : value >= 1_000_000 && value <= 3_000_000))
    : [];
  const pool = accepted.length ? accepted : wider;
  return pool.find((value) => decimalPlaces(value) === 3) ?? pool[0];
}

function oneDigitVariants(value: number): number[] {
  const negative = value < 0;
  const milli = Math.round(Math.abs(value) * 1000);
  const text = String(milli);
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    for (let digit = 0; digit <= 9; digit += 1) {
      if (String(digit) === text[i]) continue;
      const next = text.slice(0, i) + String(digit) + text.slice(i + 1);
      const parsed = Number(next) / 1000;
      out.push(negative ? -parsed : parsed);
    }
  }
  return out;
}

/** 2157316 beside a cluster of 2287xxx becomes 2287316 when the last four digits already agree. */
function prefixSnap(value: number, center: number, digits: number): number | undefined {
  const whole = Math.floor(Math.abs(value));
  const centerWhole = Math.floor(Math.abs(center));
  const frac = Math.abs(value) - whole;
  const current = String(whole).padStart(digits, '0');
  const target = String(centerWhole).padStart(digits, '0');
  if (current.length !== digits || target.length !== digits) return undefined;
  const tail = current.slice(-4);
  const centerTail = target.slice(-4);
  if (Math.abs(Number(tail) - Number(centerTail)) > 40) return undefined;
  return Number(target.slice(0, digits - 4) + tail) + frac;
}

function fixOne(value: number, center: number, ok: (value: number) => boolean, digits: number): number {
  const snapped = prefixSnap(value, center, digits);
  const original = Math.abs(value - center);
  const outlier = !ok(value) || original > 1500;
  let best = value;
  let bestDistance = original;
  const pool = [...oneDigitVariants(value)];
  if (snapped != null) pool.push(snapped);
  for (const candidate of pool) {
    if (!ok(candidate)) continue;
    const distance = Math.abs(candidate - center);
    if (outlier && distance < original / 8 && distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return ok(best) ? best : value;
}

export function correctQueretaro(points: UtmPair[]): UtmPair[] {
  if (points.length < 3) {
    return points.filter((point) => inX(point.x) && inY(point.y));
  }
  const xs = points.map((point) => point.x).filter(inX);
  const ys = points.map((point) => point.y).filter(inY);
  const centerX = xs.length ? median(xs) : median(points.map((point) => point.x));
  const centerY = ys.length ? median(ys) : median(points.map((point) => point.y));
  const fixed = points.map((point) => ({
    x: fixOne(point.x, centerX, inX, 6),
    y: fixOne(point.y, centerY, inY, 7),
  }));
  return fixed.filter((point) => inX(point.x) && inY(point.y));
}
