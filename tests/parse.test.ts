import { describe, expect, it } from 'vitest';
import { layoutTextItems } from '../src/ocr/layout';
import { parseCertificateText } from '../src/lib/parseDocument';
import { parseVertexTable } from '../src/lib/vertices';

const pageOne = `
REGISTRO AGRARIO NACIONAL
CERTIFICADO PARCELARIO
Número de certificado: 000123456789
Ejido: El Salitre
Municipio: Querétaro
Estado: Querétaro
Nombre del titular: María Elena Hernández Ruiz
Número de parcela: 317
Zona: Z-O7
Polígono: P2 / 2
Superficie: 10-20-32,230
`;

const pageTwo = `
Cuadro de construcción
Vértice\tX\tY
1\t348210.552\t2278450.331
2\t348260.104\t2278450.880
3\t348259.440\t2278402.115
4\t348209.900\t2278401.600
`;

describe('lectura del certificado', () => {
  it('junta datos de la primera página y vértices de la segunda', () => {
    const parsed = parseCertificateText(`${pageOne}\n${pageTwo}`);
    expect(parsed.docType).toBe('certificado');
    expect(parsed.numeroDocumento).toBe('000123456789');
    expect(parsed.numeroParcela).toBe('317');
    expect(parsed.zona).toBe('Z-07');
    expect(parsed.poligono).toBe('P2/2');
    expect(parsed.titular).toBe('María Elena Hernández Ruiz');
    expect(parsed.superficie).toBe('10-20-32.230');
    expect(parsed.ejido).toBe('El Salitre');
    expect(parsed.municipio).toBe('Querétaro');
    expect(parsed.estado).toBe('Querétaro');
    expect(parsed.vertices).toHaveLength(4);
    expect(parsed.vertices[0]).toMatchObject({ label: '1', x: '348210.552', y: '2278450.331' });
    expect(parsed.missing).toEqual([]);
  });

  it('reconoce un título de propiedad', () => {
    const parsed = parseCertificateText('TÍTULO DE PROPIEDAD\nNúmero de título: AB-0091\nNúmero de parcela: 12');
    expect(parsed.docType).toBe('titulo');
    expect(parsed.numeroDocumento).toBe('AB-0091');
    expect(parsed.found).toContain('número de título');
  });

  it('pega filas sueltas de una tabla', () => {
    const vertices = parseVertexTable('1, 348210.552, 2278450.331\n2, 348260.104, 2278450.880\nVértice X Y');
    expect(vertices.map((vertex) => vertex.label)).toEqual(['1', '2']);
  });

  it('conserva columnas cuando el PDF trae el texto por coordenadas', () => {
    const text = layoutTextItems([
      { str: '1', x: 10, y: 100, h: 10 },
      { str: '348210.552', x: 80, y: 100, h: 10 },
      { str: '2278450.331', x: 180, y: 101, h: 10 },
      { str: '2', x: 10, y: 80, h: 10 },
      { str: '348260.104', x: 80, y: 80, h: 10 },
      { str: '2278450.880', x: 180, y: 80, h: 10 },
    ]);
    expect(parseVertexTable(text)).toHaveLength(2);
  });
});
