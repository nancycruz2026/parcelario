import type { ParsedVertex } from '../types';
import { formatCoord, parseCoord } from './numbers';

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Easting and northing used by Mexican UTM titles, including Querétaro (zone 14). */
function mexicoPair(nums: number[]): { x: number; y: number } | null {
  const easts = nums.filter((n) => n >= 100_000 && n <= 900_000);
  const norths = nums.filter((n) => n >= 1_400_000 && n <= 3_700_000);
  if (!easts.length || !norths.length) return null;
  // Si hay varios candidatos, el que trae decimales es la coordenada: un rumbo
  // leído sin símbolos (45°12'30" → 451230) o un folio no traen decimales.
  const pick = (list: number[]): number => {
    const withDecimals = list.filter((n) => !Number.isInteger(n));
    const pool = withDecimals.length ? withDecimals : list;
    return pool[pool.length - 1];
  };
  return { x: pick(easts), y: pick(norths) };
}

/** Un rumbo como N 45°12'30" E no es una coordenada, aunque al quitarle los símbolos queden 6 dígitos. */
function looksLikeBearing(cell: string): boolean {
  return /[°º˚]/.test(cell) || /\d\s*['′’]\s*\d{1,2}\s*(?:["″”]|'')/.test(cell);
}

function coordTokens(line: string): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  const re =
    /(?<![\d])(?:([12])\s*[., ]\s*(\d{3})\s*[., ]\s*(\d{3})\s*[.,]\s*(\d{3})|(\d{3})\s*[, ]\s*(\d{3})\s*[.,]\s*(\d{3})|([12]\d{6})\s*[.,]\s*(\d{3})|([1-9]\d{5})\s*[.,]\s*(\d{3})|\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,4})?|\d{5,8}(?:[.,]\d{1,4})?)(?![\d])/g;
  for (const match of line.matchAll(re)) {
    const n = match[1]
      ? Number(`${match[1]}${match[2]}${match[3]}.${match[4]}`)
      : match[5]
        ? Number(`${match[5]}${match[6]}.${match[7]}`)
        : match[8]
          ? Number(`${match[8]}.${match[9]}`)
          : match[10]
            ? Number(`${match[10]}.${match[11]}`)
            : parseCoord(match[0]);
    if (n == null || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out;
}

function splitRow(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  if (trimmed.includes('\t')) return trimmed.split('\t').map((cell) => cell.trim()).filter(Boolean);
  if (trimmed.includes(';')) return trimmed.split(';').map((cell) => cell.trim()).filter(Boolean);
  const csv = trimmed.split(',');
  if (csv.length === 3 && csv.every((cell) => cell.trim()) && !/\d,\d{3}/.test(trimmed)) {
    return csv.map((cell) => cell.trim());
  }
  return trimmed.split(/\s+/).filter(Boolean);
}

function rowToVertex(cells: string[], index: number): ParsedVertex | null {
  const nums: number[] = [];
  const texts: string[] = [];
  for (const cell of cells) {
    const cleaned = cell.replace(/[()]/g, '');
    const n = looksLikeBearing(cleaned) ? null : parseCoord(cleaned);
    if (n != null && /\d/.test(cleaned)) nums.push(n);
    else texts.push(cell);
  }
  const pair = mexicoPair(nums.length ? nums : coordTokens(cells.join(' ')));
  if (pair) {
    const indexLabel = nums.find((n) => Number.isInteger(n) && n >= 1 && n <= 99_999 && !isEast(n) && !isNorth(n));
    const label = texts.join(' ').replace(/^v[eé]rtice\.?\s*/i, '').trim() || (indexLabel != null ? String(indexLabel) : String(index));
    return { label, x: formatCoord(pair.x), y: formatCoord(pair.y) };
  }
  if (nums.length < 2) return null;
  let label = texts.join(' ').replace(/^v[eé]rtice\.?\s*/i, '').trim();
  let rest = nums;
  if (nums.length >= 3 && nums[0] >= 0 && nums[0] < 10000 && Number.isInteger(nums[0])) {
    if (!label) label = String(nums[0]);
    rest = nums.slice(1);
  }
  if (!label) label = String(index);
  let x = rest[0];
  let y = rest[1];
  if (x > 1_000_000 && y < 1_000_000) {
    const swap = x;
    x = y;
    y = swap;
  }
  if (y < 500_000 || y > 4_500_000 || x < 20_000 || x > 1_500_000) return null;
  return { label, x: formatCoord(x), y: formatCoord(y) };
}

function remember(out: ParsedVertex[], vertex: ParsedVertex | null) {
  if (!vertex) return;
  const previous = out[out.length - 1];
  if (previous && previous.x === vertex.x && previous.y === vertex.y) return;
  if (out.some((item) => item.x === vertex.x && item.y === vertex.y)) return;
  const station = Number(vertex.label);
  const keepStation = Number.isInteger(station) && station >= 1000 && station <= 99_999 && vertex.label.trim() === String(station);
  out.push({ ...vertex, label: keepStation ? vertex.label.trim() : String(out.length + 1) });
}

function isEast(n: number): boolean {
  return n >= 100_000 && n <= 900_000;
}

function isNorth(n: number): boolean {
  return n >= 1_400_000 && n <= 3_700_000;
}

/** Reads a vertex table from pasted text or OCR, in Este/Norte order. A distance column is ignored. */
export function parseVertexTable(text: string): ParsedVertex[] {
  const table = text.match(/TABLA\n([\s\S]*?)\nFIN TABLA/);
  if (table) {
    const fromTable = parseVertexLines(table[1]);
    if (fromTable.length >= 3) return fromTable;
  }
  return parseVertexLines(text);
}

function parseVertexLines(text: string): ParsedVertex[] {
  const out: ParsedVertex[] = [];
  const lines = text.replace(/\r/g, '').split('\n');
  let pendingEast: number | null = null;
  for (const line of lines) {
    const folded = fold(line);
    const tokens = coordTokens(line);
    const hasBigNumber = tokens.some((n) => n >= 20_000);
    if (!hasBigNumber && /vertice|este|norte|coordenada|cuadro|construc|distancia/.test(folded)) continue;
    const easts = tokens.filter(isEast);
    const norths = tokens.filter(isNorth);
    if (easts.length === 1 && norths.length === 0) {
      pendingEast = easts[0];
      continue;
    }
    if (norths.length === 1 && easts.length === 0 && pendingEast != null) {
      remember(out, { label: '', x: formatCoord(pendingEast), y: formatCoord(norths[0]) });
      pendingEast = null;
      continue;
    }
    pendingEast = null;
    const row = splitRow(line);
    let vertex = row ? rowToVertex(row, out.length + 1) : null;
    if (!vertex) {
      const pair = mexicoPair(tokens);
      if (pair) vertex = { label: String(out.length + 1), x: formatCoord(pair.x), y: formatCoord(pair.y) };
    }
    remember(out, vertex);
  }
  if (out.length >= 3) return out;
  const scanned = scanUtmPairs(text);
  if (scanned.length > out.length) return scanned;
  for (const pair of scanned) remember(out, pair);
  return out;
}

/** Easting (6 digits) and northing (7 digits) even when OCR splits them onto their own lines. */
function scanUtmPairs(text: string): ParsedVertex[] {
  const hits: Array<{ index: number; kind: 'e' | 'n'; value: number }> = [];
  const re =
    /(?<![\d])(?:([12])\s*[., ]\s*(\d{3})\s*[., ]\s*(\d{3})\s*[.,]\s*(\d{3})|(\d{3})\s*[, ]\s*(\d{3})\s*[.,]\s*(\d{3})|([12]\d{6})\s*[.,]\s*(\d{3})|([1-9]\d{5})\s*[.,]\s*(\d{3}))(?![\d])/g;
  for (const match of text.matchAll(re)) {
    if (match[1]) hits.push({ index: match.index ?? 0, kind: 'n', value: Number(`${match[1]}${match[2]}${match[3]}.${match[4]}`) });
    else if (match[5]) hits.push({ index: match.index ?? 0, kind: 'e', value: Number(`${match[5]}${match[6]}.${match[7]}`) });
    else if (match[8]) hits.push({ index: match.index ?? 0, kind: 'n', value: Number(`${match[8]}.${match[9]}`) });
    else if (match[10]) hits.push({ index: match.index ?? 0, kind: 'e', value: Number(`${match[10]}.${match[11]}`) });
  }
  const pairs: ParsedVertex[] = [];
  const used = new Set<number>();
  for (let i = 0; i < hits.length; i += 1) {
    if (used.has(i)) continue;
    const here = hits[i];
    let partner = -1;
    for (let j = i + 1; j < hits.length; j += 1) {
      if (hits[j].index - here.index > 80) break;
      if (hits[j].kind !== here.kind) {
        partner = j;
        break;
      }
    }
    if (partner < 0) continue;
    used.add(i);
    used.add(partner);
    const east = here.kind === 'e' ? here.value : hits[partner].value;
    const north = here.kind === 'n' ? here.value : hits[partner].value;
    if (!isEast(east) || !isNorth(north)) continue;
    pairs.push({ label: String(pairs.length + 1), x: formatCoord(east), y: formatCoord(north) });
  }
  return pairs;
}
