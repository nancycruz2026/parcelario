export type Superficie = {
  hectares: number;
  areas: number;
  canonical: string;
  hectaresText: string;
  squareMeters: number;
};

function formatDivision(numer: bigint, denom: bigint): string {
  const neg = numer < 0n;
  const n = neg ? -numer : numer;
  const whole = n / denom;
  let rem = n % denom;
  let frac = '';
  for (let i = 0; i < 10 && rem !== 0n; i += 1) {
    rem *= 10n;
    frac += String(rem / denom);
    rem %= denom;
  }
  frac = frac.replace(/0+$/, '');
  const body = frac ? `${whole}.${frac}` : String(whole);
  return neg ? `-${body}` : body;
}

/**
 * Official agrarian surface: hectares-áreas-centiáreas, e.g. 10-20-32.230.
 * 1 ha = 100 áreas = 10 000 centiáreas = 10 000 m².
 */
export function parseSuperficie(input: string): Superficie | null {
  const raw = input.trim().replace(/[‐‑‒–—]/g, '-').replace(/\s+/g, ' ');
  if (!raw) return null;
  const hyphen = raw.match(/^(\d+)\s*-\s*(\d+)\s*-\s*(\d+(?:[.,]\d+)?)(?:\s*(?:ha|has|hectáreas?|hectareas?))?$/i);
  const words = raw.match(
    /^(\d+)\s*(?:ha|has|hectáreas?|hectareas?)\s+(\d+)\s*(?:a|as|áreas?|areas?)\s+(\d+(?:[.,]\d+)?)(?:\s*(?:ca|cas|centiáreas?|centiareas?))?$/i,
  );
  const match = hyphen || words;
  if (!match) return null;
  const hectares = Number(match[1]);
  const areas = Number(match[2]);
  const cc = match[3].replace(',', '.');
  if (!Number.isInteger(hectares) || !Number.isInteger(areas) || hectares < 0 || areas < 0 || areas > 999) {
    return null;
  }
  if (!/^\d+(\.\d+)?$/.test(cc)) return null;
  const [intPart, frac = ''] = cc.split('.');
  if (intPart.length > 5) return null;
  const scale = frac.length;
  const factor = 10n ** BigInt(scale);
  const ccScaled = BigInt((intPart + frac).replace(/^0+(?=\d)/, '') || '0');
  const m2Scaled = BigInt(hectares) * 10000n * factor + BigInt(areas) * 100n * factor + ccScaled;
  const ccInt = (intPart.replace(/^0+(?=\d)/, '') || '0').padStart(2, '0');
  const canonical = `${hectares}-${String(areas).padStart(2, '0')}-${ccInt}${frac ? `.${frac}` : ''}`;
  return {
    hectares,
    areas,
    canonical,
    hectaresText: formatDivision(m2Scaled, factor * 10000n),
    squareMeters: Number(m2Scaled) / Number(factor),
  };
}

export function superficieLine(input: string): string {
  const parsed = parseSuperficie(input);
  if (!parsed) return input.trim();
  return `${parsed.hectaresText} ha (${parsed.canonical})`;
}

export function formatHaFromM2(squareMeters: number): string {
  const ha = squareMeters / 10000;
  return ha
    .toFixed(6)
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '');
}
