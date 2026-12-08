import { describe, expect, it } from 'vitest';
import { pairColumns, type BoxWord } from '../src/lib/coordRows';
import { parseCertificateText } from '../src/lib/parseDocument';
import { ringArea } from '../src/lib/polygon';
import { findCoordColumns } from '../src/lib/tableGrid';
import { formatDiffPercent } from '../src/lib/assess';
import { correctQueretaro, readCell } from '../src/lib/utmFix';
import { parseVertexTable } from '../src/lib/vertices';

function word(text: string, y: number, h = 40): BoxWord {
  return { text, x0: 0, y0: y, x1: 80, y1: y + h };
}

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

describe('parcela 68, fotos claras', () => {
  const cover = `
TÍTULO DE PROPIEDAD
N° 000001003428
QUE AMPARA LA PARCELA
N° 68 Z-03 P1/1 , DEL EJIDO VIBORILLAS
MUNICIPIO DE COLÓN
ESTADO DE QUERÉTARO , CON UNA SUPERFICIE DE 8-99-15.290 ha.
A FAVOR DE ALMARAZ ROQUE JOSE LORENZO
CON PARCELA 60 Y CON LA PARCELA 71
`;

  it('lee título, ejido, colonia y estado sin tragarse CON UNA', () => {
    const parsed = parseCertificateText(cover);
    expect(parsed.numeroDocumento).toBe('000001003428');
    expect(parsed.numeroParcela).toBe('68');
    expect(parsed.zona).toBe('Z-03');
    expect(parsed.poligono).toBe('P1/1');
    expect(parsed.ejido).toBe('VIBORILLAS');
    expect(parsed.municipio).toBe('COLÓN');
    expect(parsed.estado).toBe('QUERÉTARO');
    expect(parsed.superficie).toBe('8-99-15.290');
    expect(parsed.titular).toBe('ALMARAZ ROQUE JOSE LORENZO');
  });

  it('toma COLÓN aunque el valor vaya entre rayas o en la línea de arriba, y noventa pegado a centiáreas', () => {
    const parsed = parseCertificateText(`
      TÍTULO DE PROPIEDAD N° 000001003428
      N° 68 Z-03 P1/1, DEL EJIDO VIBORILLAS
      COLÓN
      MUNICIPIO DE
      ESTADO DE QUERÉTARO CONUNASUPERFICIE DE 9815290 ha.
      OCHO HECTAREAS, NOVENTA Y NUEVE AREAS, QUINCE PUNTO DOSCIENTOS NOVENTACENTIAREAS
      A FAVOR DE ALMARAZ ROQUE JOSE LORENZO
    `);
    expect(parsed.municipio).toBe('COLÓN');
    expect(parsed.estado).toBe('QUERÉTARO');
    expect(parsed.superficie).toBe('8-99-15.290');
    expect(parsed.zona).toBe('Z-03');
    expect(parsed.poligono).toBe('P1/1');
    expect(parsed.ejido).toBe('VIBORILLAS');
    const messy = parseCertificateText(`
      MUNICIPIO DE Soon
      ESTADO DE QUERÉTARO, CON UNA SUPERFICIE DE
      OCHO HECTAREAS, NOVENTA Y NUEVE AREAS, QUINCE PUNTO DOSCIENTOS
      HOYENTA CENTAREAS
      NACIDO EN VIBORILLAS, COLON, QUERETARO
    `);
    expect(messy.municipio).toBe('COLÓN');
    expect(messy.superficie).toBe('8-99-15.290');
  });

  it('redondea un porcentaje enorme a entero', () => {
    expect(formatDiffPercent(44789.1)).toBe('44789');
    expect(formatDiffPercent(0.84)).toBe('0.8');
  });

  it('lee 68 cuando el escáner escribe la zona como 2-03', () => {
    const scanned = parseCertificateText('QUE AMPARA LA PARCELA\n68 2-03 P1/1 , DEL EJIDO VIBORILLAS');
    expect(scanned.numeroParcela).toBe('68');
    expect(scanned.zona).toBe('Z-03');
    expect(scanned.poligono).toBe('P1/1');
  });

  it('junta X y Y de la misma fila aunque el texto plano los desplace', () => {
    const east = [
      word('576,013.288', 413, 118),
      word('376,258.44]', 583, 118),
      word('376,259', 742, 40),
      word('053', 762, 113),
      word('375,', 923, 40),
      word('910.668', 930, 40),
    ];
    const north = [
      word('2277,', 400, 120),
      word('846.079', 410, 110),
      word('2,277,831.', 570, 110),
      word('180', 575, 100),
      word('2,277,524.680', 766, 165),
      word('2.171', 946, 30),
      word('554.262', 960, 80),
    ];
    const pairs = pairColumns(east, north);
    expect(pairs).toEqual([
      { x: 376013.288, y: 2277846.079 },
      { x: 376258.441, y: 2277831.18 },
      { x: 376259.053, y: 2277524.68 },
      { x: 375910.668, y: 2277554.262 },
    ]);
    expect(ringArea(pairs) / 10000).toBeCloseTo(8.9915, 2);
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

describe('columnas del cuadro', () => {
  it('separa este y norte por las líneas, incluyendo la fila más baja', () => {
    const width = 500;
    const height = 400;
    const gray = new Uint8Array(width * height);
    gray.fill(255);
    const paint = (x: number, y: number) => {
      if (x >= 0 && y >= 0 && x < width && y < height) gray[y * width + x] = 0;
    };
    for (const y of [20, 100, 180, 260, 340]) {
      for (let x = 40; x < 480; x += 1) paint(x, y);
    }
    for (const x of [180, 320, 470]) {
      for (let y = 20; y <= 340; y += 1) paint(x, y);
    }
    const columns = findCoordColumns(gray, width, height);
    expect(columns?.east).toEqual([180, 320]);
    expect(columns?.north).toEqual([320, 470]);
    expect(columns && columns.bottom).toBeGreaterThan(340);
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
