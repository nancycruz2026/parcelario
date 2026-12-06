import type { ParsedVertex } from '../types';
import { formatCoord, parseCoord } from './numbers';

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Easting and northing used by Mexican UTM titles, including Querétaro (zone 14). */
function mexicoPair(nums: number[]): { x: number; y: number } | null {
  let x: number | null = null;
  let y: number | null = null;
  for (const n of nums) {
    if (n >= 100_000 && n <= 900_000) x = n;
    else if (n >= 1_400_000 && n <= 3_700_000) y = n;
  }
  if (x == null || y == null) return null;
  return { x, y };
}

function coordTokens(line: string): number[] {
  const out: number[] = [];
  const re = /\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,4})?|\d{5,8}(?:[.,]\d{1,4})?/g;
  for (const match of line.matchAll(re)) {
    const n = parseCoord(match[0]);
    if (n != null) out.push(n);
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
    const n = parseCoord(cleaned);
    if (n != null && /\d/.test(cleaned)) nums.push(n);
    else texts.push(cell);
  }
  const pair = mexicoPair(nums.length ? nums : coordTokens(cells.join(' ')));
  if (pair) {
    const indexLabel = nums.find((n) => n >= 1 && n <= 400 && Number.isInteger(n) && n < 100_000);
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
  out.push({ ...vertex, label: String(out.length + 1) });
}

function isEast(n: number): boolean {
  return n >= 100_000 && n <= 900_000;
}

function isNorth(n: number): boolean {
  return n >= 1_400_000 && n <= 3_700_000;
}

/** Reads a vertex table from pasted text or OCR, in Este/Norte order. A distance column is ignored. */
export function parseVertexTable(text: string): ParsedVertex[] {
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
  return out;
}
