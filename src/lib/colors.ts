export const DEFAULT_FILL = '#FF80C0';
export const DEFAULT_BORDER = '#000000';

export const FILL_PALETTE = [
  { name: 'Rosa', hex: '#FF80C0' },
  { name: 'Amarillo', hex: '#F5C518' },
  { name: 'Verde', hex: '#2FBF71' },
  { name: 'Azul', hex: '#3D8BFF' },
  { name: 'Naranja', hex: '#F07A28' },
  { name: 'Morado', hex: '#8B6BCF' },
  { name: 'Blanco', hex: '#FFFFFF' },
] as const;

export const BORDER_PALETTE = [
  { name: 'Negro', hex: '#000000' },
  { name: 'Blanco', hex: '#FFFFFF' },
  { name: 'Azul', hex: '#123A6B' },
  { name: 'Verde', hex: '#1B3A2F' },
] as const;

/** KML color is aabbggrr. Fill alpha stays 4d (~30%). The spec default is 4dC080FF. */
export function kmlColor(hex: string, alpha: string): string {
  const h = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(h)) throw new Error('Elige un color en formato #RRGGBB.');
  if (alpha.toLowerCase() === '4d' && h.toUpperCase() === 'FF80C0') return '4dC080FF';
  const r = h.slice(0, 2);
  const g = h.slice(2, 4);
  const b = h.slice(4, 6);
  return `${alpha}${b}${g}${r}`.toLowerCase();
}
