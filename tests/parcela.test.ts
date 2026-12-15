import { describe, expect, it } from 'vitest';
import { parseCertificateText } from '../src/lib/parseDocument';

const LINEA = 'INDIVIDUOS RESPECTO DE LA PARCELA N* __ 235,22 P 2/2            —';
const COLINDANCIAS = [
  'NORESTE 160.892 MTS., 3.994 MTS. CON TIERRAS DE USO COMUN ZONA 1 Y 60.868 MTS. CON PARCELA 88',
  'SURESTE 344.632 MTS. CON PARCELA 90 Y 3.670 MTS. CON DERECHO DE PASO',
  '4.038 MTS. CON PARCELA 86 NOROESTE 4.051 MTS.',
  'PARCELA 88 PARCELA 88',
].join('\n');

describe('número de parcela', () => {
  it('toma el de "respecto de la parcela" y no el que se repite en las colindancias', () => {
    const parsed = parseCertificateText(`${COLINDANCIAS}\n${LINEA}\n${COLINDANCIAS}`);
    expect(parsed.numeroParcela).toBe('235');
  });

  it('lee "22 P 2/2" como zona 2, polígono 2/2', () => {
    const parsed = parseCertificateText(`${LINEA}\n${COLINDANCIAS}`);
    expect(parsed.zona).toBe('Z-02');
    expect(parsed.poligono).toBe('P2/2');
  });

  it('también con la Z bien leída', () => {
    const parsed = parseCertificateText('RESPECTO DE LA PARCELA N° 235, Z 2 P 2/2\nCON PARCELA 88');
    expect(parsed.numeroParcela).toBe('235');
    expect(parsed.zona).toBe('Z-02');
    expect(parsed.poligono).toBe('P2/2');
  });
});

describe('municipio', () => {
  it('lee "EL MARQUES" con su acento y no la inscripción del registro', () => {
    const parsed = parseCertificateText('MUNICIPIO DE EL MARQUES\nESTADO DE QUERETARO\nMUNICIPIO : INSCRIPCIÓN\nMARQUES AREA TERRENO');
    expect(parsed.municipio).toBe('EL MARQUÉS');
    expect(parsed.estado).toBe('QUERÉTARO');
  });
});

describe('titular', () => {
  it('lee "A FAVORDE" aunque el OCR pegue las palabras', () => {
    const parsed = parseCertificateText('EXPIDE EL PRESENTE CERTIFICADO A FAVORDE SANCHEZ HERNANDEZ FRANCISCO JAVIER\nCON UNA SUPERFICIE');
    expect(parsed.titular).toMatch(/SANCHEZ HERNANDEZ FRANCISCO JAVIER/);
  });
});
