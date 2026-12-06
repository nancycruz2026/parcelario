/** Parses a coordinate or meter value. Accepts decimal comma, thousands separators, and OCR dots used as thousands. */
export function parseCoord(raw: string): number | null {
  let s = raw.trim().replace(/\s+/g, '').replace(/[^\d.,+-]/g, '');
  if (!s) return null;
  let neg = false;
  if (s[0] === '+' || s[0] === '-') {
    neg = s[0] === '-';
    s = s.slice(1);
  }
  const dots = s.split('.').length - 1;
  const commas = s.split(',').length - 1;
  if (dots >= 2 && commas >= 1) {
    const decimalAt = s.lastIndexOf('.');
    const head = s.slice(0, decimalAt).replace(/[.,]/g, '');
    const tail = s.slice(decimalAt + 1);
    if (/^\d{1,4}$/.test(tail) && head.length >= 1) s = `${head}.${tail}`;
  } else if (dots >= 2 && !s.includes(',')) {
    const parts = s.split('.');
    const last = parts[parts.length - 1] ?? '';
    const groups = parts.slice(1, -1);
    if (last.length === 3 && parts[0].length >= 1 && parts[0].length <= 3 && groups.every((part) => part.length === 3)) {
      s = `${parts.slice(0, -1).join('')}.${last}`;
    }
  }
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else if (/^\d+,\d+$/.test(s)) s = s.replace(',', '.');
    else return null;
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

export function formatCoord(n: number): string {
  if (!Number.isFinite(n)) return '';
  const neg = n < 0;
  const body = Math.abs(n)
    .toFixed(3)
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '');
  return neg ? `-${body}` : body;
}
