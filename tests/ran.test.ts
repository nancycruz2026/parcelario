import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assessDraft } from '../src/lib/assess';
import { emptyDraft } from '../src/lib/draft';
import { mergeParsed, parseCertificateText, parseSummary } from '../src/lib/parseDocument';
import { parseVertexTable } from '../src/lib/vertices';

const here = dirname(fileURLToPath(import.meta.url));
const ocr = readFileSync(join(here, 'fixtures/titulo235.ocr.txt'), 'utf8');

const expected = [
  [358753.942, 2287406.151],
  [358757.973, 2287405.748],
  [358957.303, 2287378.201],
  [359069.536, 2287282.921],
  [359072.327, 2287280.062],
  [359045.583, 2287205.385],
  [359042.069, 2287206.508],
  [358714, 2287312],
  [358714.793, 2287315.807],
  [358710.922, 2287316.958],
];

describe('título RAN 235', () => {
  const parsed = parseCertificateText(ocr);

  it('lee parcela, zona y polígono en la misma frase', () => {
    expect(parsed.docType).toBe('titulo');
    expect(parsed.numeroDocumento).toBe('1003471/00002');
    expect(parsed.numeroParcela).toBe('235');
    expect(parsed.zona).toBe('Z-02');
    expect(parsed.poligono).toBe('P2/2');
    expect(parsed.titular).toBe('SANCHEZ HERNANDEZ FRANCISCO JAVIER');
    expect(parsed.superficie).toBe('3-90-52.291');
    expect(parsed.ejido).toBe('SAN JOSE EL ALTO');
    expect(parsed.municipio).toBe('QUERETARO');
    expect(parsed.estado).toBe('QUERETARO');
    expect(parsed.missing.filter((item) => item === 'zona' || item === 'polígono')).toEqual([]);
  });

  it('lee los 10 vértices con comas de millares e ignora la distancia y el ruido', () => {
    expect(parsed.vertices).toHaveLength(10);
    parsed.vertices.forEach((vertex, index) => {
      expect(Number(vertex.x)).toBeCloseTo(expected[index][0], 3);
      expect(Number(vertex.y)).toBeCloseTo(expected[index][1], 3);
    });
  });

  it('no bloquea el KMZ si faltan zona y polígono', () => {
    const partial = parseCertificateText('TITULO DE PROPIEDAD\nParcela No. 12\n1 348210.552 2278450.331\n2 348260.104 2278450.880\n3 348259.440 2278402.115');
    expect(partial.numeroParcela).toBe('12');
    expect(partial.vertices).toHaveLength(3);
    expect(partial.missing).toContain('zona');
    expect(partial.missing).toContain('polígono');
    expect(parseSummary(partial)).toMatch(/no impide generar/i);
    const draft = emptyDraft();
    draft.numeroParcela = partial.numeroParcela ?? '';
    draft.vertices = partial.vertices.map((vertex, index) => ({ id: String(index), ...vertex }));
    const assessment = assessDraft(draft);
    expect(assessment.errors.some((error) => /zona|polígono/i.test(error))).toBe(false);
    expect(assessment.errors).toEqual([]);
  });

  it('entiende el texto que el OCR saca de la foto, con N* y zona 2-02', () => {
    const read = parseCertificateText(`
      RESPECTO DE LA PARCELA N* 235, 2-02. P2/2 , DEL
      CON
      PARCELA 88 » SUROESTE: 3.670 MTS. CON PARCELA 90
      A FAVOR DE __ SANCHEZ HERNANDEZ FRANCISCO JAVIER , NACIDO
      CON DOMICILIO EN CONOCIDO, SAN JOSE EL ALTO, QUERETARO
      CON UNA SUPERFICIE DE 3-90-52.291 ha.
      superficie 0
    `);
    expect(read.numeroParcela).toBe('235');
    expect(read.zona).toBe('Z-02');
    expect(read.poligono).toBe('P2/2');
    expect(read.titular).toBe('SANCHEZ HERNANDEZ FRANCISCO JAVIER');
    expect(read.superficie).toBe('3-90-52.291');
    expect(read.ejido).toBe('SAN JOSE EL ALTO');
    const glued = parseCertificateText('PARCELA N* 236-2-02.0202\nPARCELA N* 235-2-02-P2/2');
    expect(glued.numeroParcela).toBe('235');
    expect(glued.zona).toBe('Z-02');
    expect(glued.poligono).toBe('P2/2');
    const row = parseVertexTable('358,753.942 | 2.287,406.151');
    expect(Number(row[0]?.x)).toBeCloseTo(358753.942, 3);
    expect(Number(row[0]?.y)).toBeCloseTo(2287406.151, 3);
  });

  it('no toma la parcela de las colindancias ni una superficie en cero', () => {
    const noisy = parseCertificateText(`
      CON PARCELA 88 AL OESTE. CON LA PARCELA 90 AL SUR.
      superficie 0
      RESPECTO DE LA PARCELA N° 235, Z-02 P2/2, DEL EJIDO SAN JOSE EL ALTO
      CON UNA SUPERFICIE DE 3-90-52.291 ha.
    `);
    expect(noisy.numeroParcela).toBe('235');
    expect(noisy.zona).toBe('Z-02');
    expect(noisy.poligono).toBe('P2/2');
    expect(noisy.superficie).toBe('3-90-52.291');
    expect(noisy.ejido).toBe('SAN JOSE EL ALTO');
  });

  it('junta la carátula y el cuadro en un solo resultado', () => {
    const cover = parseCertificateText('TITULO DE PROPIEDAD N° 1003471/00002\nPARCELA N° 235, Z-02 P2/2\nA FAVOR DE SANCHEZ HERNANDEZ FRANCISCO JAVIER\nCON UNA SUPERFICIE DE 3-90-52.291');
    const table = parseCertificateText(ocr.split('CUADRO DE CONSTRUCCION')[1] ?? '');
    const merged = mergeParsed([cover, table]);
    expect(merged.numeroParcela).toBe('235');
    expect(merged.zona).toBe('Z-02');
    expect(merged.titular).toBe('SANCHEZ HERNANDEZ FRANCISCO JAVIER');
    expect(merged.superficie).toBe('3-90-52.291');
    expect(merged.vertices).toHaveLength(10);
  });

  it('acepta las variantes de zona y polígono, y las confusiones del OCR', () => {
    expect(parseCertificateText('Parcela No. 8, Z-2 P1/1').zona).toBe('Z-02');
    expect(parseCertificateText('Parcela No. 8, Z-2 P1/1').poligono).toBe('P1/1');
    expect(parseCertificateText('parcela 8 Z02 P1/1').zona).toBe('Z-02');
    expect(parseCertificateText('ZONA 2 POLIGONO 2/2\nParcela No. 8').poligono).toBe('P2/2');
    expect(parseCertificateText('RESPECTO DE LA PARCELA N° 8, 2-02 P2/2').zona).toBe('Z-02');
    expect(parseCertificateText('parcela n° 8, Z-O2 Pl/1').zona).toBe('Z-02');
    expect(parseCertificateText('parcela n° 8, Z-O2 Pl/1').poligono).toBe('P1/1');
  });
});
