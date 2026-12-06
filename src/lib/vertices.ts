import type { ParsedVertex } from '../types';
import { formatCoord, parseCoord } from './numbers';

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function splitRow(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  if (trimmed.includes('\t')) return trimmed.split('\t').map((cell) => cell.trim()).filter(Boolean);
  if (trimmed.includes(';')) return trimmed.split(';').map((cell) => cell.trim()).filter(Boolean);
  const csv = trimmed.split(',');
  if (csv.length === 3 && csv.every((cell) => cell.trim())) return csv.map((cell) => cell.trim());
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
  if (nums.length < 2) return null;
  let label = texts.join(' ').replace(/^v[eé]rtice\.?\s*/i, '').trim();
  let pair = nums;
  if (nums.length >= 3 && nums[0] >= 0 && nums[0] < 10000 && Number.isInteger(nums[0])) {
    if (!label) label = String(nums[0]);
    pair = nums.slice(1);
  }
  if (!label) label = String(index);
  let x = pair[0];
  let y = pair[1];
  if (x > 1_000_000 && y < 1_000_000) {
    const swap = x;
    x = y;
    y = swap;
  }
  if (y < 500_000 || y > 4_500_000 || x < 20_000 || x > 1_500_000) return null;
  return { label, x: formatCoord(x), y: formatCoord(y) };
}

/** Reads a vertex table from pasted text or OCR, in Este/Norte order. */
export function parseVertexTable(text: string): ParsedVertex[] {
  const out: ParsedVertex[] = [];
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const row = splitRow(line);
    if (!row || row.length < 2) continue;
    const folded = fold(row.join(' '));
    const hasBigNumber = row.some((cell) => cell.replace(/[^\d]/g, '').length >= 5);
    if (!hasBigNumber && /vertice|este|norte|coordenada|cuadro|construc/.test(folded)) continue;
    const vertex = rowToVertex(row, out.length + 1);
    if (vertex) out.push(vertex);
  }
  return out;
}
