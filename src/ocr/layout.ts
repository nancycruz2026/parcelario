export type TextPiece = {
  str: string;
  x: number;
  y: number;
  h: number;
};

/** Rebuilds visual lines from PDF text items so a coordinate table stays in columns. */
export function layoutTextItems(items: TextPiece[]): string {
  const useful = items.filter((item) => item.str);
  const sorted = [...useful].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: TextPiece[][] = [];
  for (const item of sorted) {
    const row = rows.find((candidate) => {
      const height = Math.max(item.h, candidate[0].h, 8);
      return Math.abs(candidate[0].y - item.y) <= height * 0.45;
    });
    if (row) row.push(item);
    else rows.push([item]);
  }
  return rows
    .map((row) => {
      row.sort((a, b) => a.x - b.x);
      let line = '';
      let cursor = -Infinity;
      for (const item of row) {
        if (line) {
          const gap = item.x - cursor;
          line += gap > Math.max(14, item.h) ? '\t' : line.endsWith(' ') || item.str.startsWith(' ') ? '' : ' ';
        }
        line += item.str;
        cursor = item.x + Math.max(item.str.length * Math.max(item.h * 0.45, 4), 8);
      }
      return line.trim();
    })
    .filter(Boolean)
    .join('\n');
}
