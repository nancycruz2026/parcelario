import { describe, expect, it } from 'vitest';
import { parseCertificateText } from '../src/lib/parseDocument';
import { correctQueretaro, readCell } from '../src/lib/utmFix';
import { parseVertexTable } from '../src/lib/vertices';

describe('celdas del cuadro', () => {
  it('separa este y norte aunque el OCR meta un cero de más', () => {
    expect(readCell('358,753.9042', 'east')).toBeCloseTo(358753.942, 3);
    expect(readCell('2,287,405.748', 'north')).toBeCloseTo(2287405.748, 3);
    expect(readCell('2287378201', 'north')).toBeCloseTo(2287378.201, 3);
  });

  it('acerca un este leído 350 a 359 y un norte 215 al grupo 228', () => {
    const fixed = correctQueretaro([
      { x: 358757.973, y: 2287405.748 },
      { x: 358714, y: 2287312 },
      { x: 358710.922, y: 2287316.958 },
      { x: 350072.327, y: 2287280.062 },
      { x: 358753.942, y: 2157316.958 },
    ]);
    const easts = fixed.map((point) => point.x);
    const norths = fixed.map((point) => point.y);
    expect(easts).toContain(359072.327);
    expect(norths.some((value) => Math.abs(value - 2287316.958) < 0.01)).toBe(true);
    expect(norths.some((value) => value < 2_200_000)).toBe(false);
  });
});

describe('número de parcela repetido', () => {
  it('prefiere 235, que sale en el título, aunque la línea diga 236', () => {
    const parsed = parseCertificateText(`
      SJAP 235 - Título de propiedad
      RESPECTO DE LA PARCELA N* 236-2-02.P2/2 , DEL EJIDO SAN JOSE EL ALTO
      CON UNA SUPERFICIE DE 3-90-52.291
    `);
    expect(parsed.numeroParcela).toBe('235');
    expect(parsed.zona).toBe('Z-02');
    expect(parsed.poligono).toBe('P2/2');
  });
});

describe('tabla marcada', () => {
  it('usa solo los vértices del cuadro y los numera en orden', () => {
    const parsed = parseVertexTable(`
      1 100 100
      TABLA
      358757.973 2287405.748
      358714.000 2287312.000
      358710.922 2287316.958
      FIN TABLA
    `);
    expect(parsed.map((vertex) => vertex.label)).toEqual(['1', '2', '3']);
    expect(Number(parsed[0].x)).toBeCloseTo(358757.973, 3);
  });
});
