import { describe, expect, it } from 'vitest';
import { assessDraft } from '../src/lib/assess';
import { emptyDraft } from '../src/lib/draft';
import { parseVertexTable } from '../src/lib/vertices';

const xy = (text: string) => parseVertexTable(text).map((v) => [Number(v.x), Number(v.y)]);

describe('tabla de vértices', () => {
  const esperado = [
    [354123.456, 2277831.18],
    [354200.789, 2277900.5],
    [354250.1, 2277850.25],
    [354180.3, 2277790.7],
  ];

  it('rumbo ANTES de las coordenadas', () => {
    const texto = [
      `1\t2\t45.230\tN 45°12'30" E\t354123.456\t2277831.180`,
      `2\t3\t60.100\tS 10°05'10" W\t354200.789\t2277900.500`,
      `3\t4\t55.000\tS 80°00'00" E\t354250.100\t2277850.250`,
      `4\t1\t70.500\tN 05°30'00" W\t354180.300\t2277790.700`,
    ].join('\n');
    expect(xy(texto)).toEqual(esperado);
  });

  it('rumbo DESPUÉS de las coordenadas (antes tomaba 451230 como X)', () => {
    const texto = [
      `1\t354123.456\t2277831.180\tN 45°12'30" E\t45.230`,
      `2\t354200.789\t2277900.500\tS 10°05'10" W\t60.100`,
      `3\t354250.100\t2277850.250\tS 80°00'00" E\t55.000`,
      `4\t354180.300\t2277790.700\tN 05°30'00" W\t70.500`,
    ].join('\n');
    expect(xy(texto)).toEqual(esperado);
  });

  it('rumbo separado por espacios, después de las coordenadas', () => {
    const texto = [
      `1 354123.456 2277831.180 N 45°12'30" E 45.230`,
      `2 354200.789 2277900.500 S 10°05'10" W 60.100`,
      `3 354250.100 2277850.250 S 80°00'00" E 55.000`,
      `4 354180.300 2277790.700 N 05°30'00" W 70.500`,
    ].join('\n');
    expect(xy(texto)).toEqual(esperado);
  });

  it('norte primero y este después', () => {
    const texto = ['1\t2277831.180\t354123.456', '2\t2277900.500\t354200.789', '3\t2277850.250\t354250.100', '4\t2277790.700\t354180.300'].join('\n');
    expect(xy(texto)).toEqual(esperado);
  });

  it('miles con coma', () => {
    const texto = ['1  354,123.456  2,277,831.180', '2  354,200.789  2,277,900.500', '3  354,250.100  2,277,850.250'].join('\n');
    expect(xy(texto)).toEqual(esperado.slice(0, 3));
  });
});

describe('estación del cuadro', () => {
  it('conserva el número de estación y no lo renumera', () => {
    const parsed = parseVertexTable('TABLA\n3031 384016.755 2287434.054\n3039 384056.258 2287373.112\n3040 384013.873 2287359.153\nFIN TABLA');
    expect(parsed.map((vertex) => vertex.label)).toEqual(['3031', '3039', '3040']);
    expect(parsed.map((vertex) => Number(vertex.x))).toEqual([384016.755, 384056.258, 384013.873]);
  });
});

describe('avisos del polígono', () => {
  it('avisa cuando un vértice cae a más de 10 km', () => {
    const d = emptyDraft();
    d.vertices = [
      ['1', '354100', '2277800'],
      ['2', '354200', '2277800'],
      ['3', '451230', '2277900'],
      ['4', '354100', '2277900'],
    ].map(([label, x, y], i) => ({ id: String(i), label, x, y }));
    const a = assessDraft(d);
    expect(a.warnings.some((w) => w.includes('a más de 10 km'))).toBe(true);
  });

  it('no avisa en una parcela normal', () => {
    const d = emptyDraft();
    d.vertices = [
      ['1', '354100', '2277800'],
      ['2', '354200', '2277800'],
      ['3', '354200', '2277900'],
      ['4', '354100', '2277900'],
    ].map(([label, x, y], i) => ({ id: String(i), label, x, y }));
    expect(assessDraft(d).warnings).toEqual([]);
  });
});
