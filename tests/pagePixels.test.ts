import { describe, expect, it } from 'vitest';
import { fittedSize } from '../src/lib/pagePixels';
import { parseCertificateText } from '../src/lib/parseDocument';

describe('tamaño de la página para OCR', () => {
  it('baja de escala una hoja CamScanner de 2424×4032 puntos', () => {
    const fitted = fittedSize(2424, 4032);
    expect(fitted.scale).toBeLessThan(1);
    expect(Math.max(fitted.width, fitted.height)).toBeLessThanOrEqual(3200);
    expect(fitted.width * fitted.height).toBeLessThanOrEqual(12_000_000);
  });

  it('deja una carta cerca de 300 dpi sin pasar de 12 megapíxeles', () => {
    const fitted = fittedSize(612, 792);
    expect(fitted.scale).toBeGreaterThan(2.5);
    expect(Math.max(fitted.width, fitted.height)).toBeLessThanOrEqual(3500);
    expect(fitted.width * fitted.height).toBeLessThanOrEqual(12_000_000);
  });
});

describe('OCR ruidoso del título', () => {
  it('lee 235-2-02P2/2 y la superficie con punto en lugar del guion', () => {
    const parsed = parseCertificateText(`
      TITULO DE PROPIEDAD
      RESPECTO DE LA PARCELA N* 235-2-02P2/2 , DEL
      CON PARCELA 88 Y CON PARCELA 90
      A FAVOR DE SANCHEZ HERNANDEZ FRANCISCOJAVIER , NACIDO
      CON DOMICILIO EN CONOCIDO, SAN JOSE EL ALTO, QUERETARO
      MUNICIPIO DE auERÉrARO
      ESTADO DE ouerérare
      CON UNA SUPERFICIE DE 3.90-52.291 ha.
    `);
    expect(parsed.numeroParcela).toBe('235');
    expect(parsed.zona).toBe('Z-02');
    expect(parsed.poligono).toBe('P2/2');
    expect(parsed.titular).toContain('FRANCISCO JAVIER');
    expect(parsed.superficie).toBe('3-90-52.291');
    expect(parsed.ejido).toBe('SAN JOSE EL ALTO');
    expect(parsed.municipio?.toUpperCase()).toContain('QUERETARO');
    expect(parsed.estado?.toUpperCase()).toContain('QUERETARO');
  });

  it('lee la parcela 242 de CamScanner aunque la Z parezca 7 y la superficie venga pegada', () => {
    const parsed = parseCertificateText(`
      CERTIFICADO PARCELARIO
      QUE AMPARA LA PARCELA N° 242 7-07 P2/2
      DEL EJIDO SAN JOSE EL ALTO
      MUNICIPIO DE QUERÉTARO
      ESTADO DE QUERÉTARO
      CON UNASUPERFICIEDE 2-2283.280 ha,
      DOS HECTAREAS, VEINTIDOS AREAS, OCHENTA Y TRES PUNTO DOSCIENTOS OCHENTA
      A FAVOR DE SANCHEZ HERNANDEZ JESUS ALBERTO
    `);
    expect(parsed.numeroParcela).toBe('242');
    expect(parsed.zona).toBe('Z-07');
    expect(parsed.poligono).toBe('P2/2');
    expect(parsed.superficie).toBe('2-22-83.280');
    expect(parsed.ejido).toBe('SAN JOSE EL ALTO');
    expect(parsed.titular).toContain('JESUS ALBERTO');
  });

  it('arma la superficie con las palabras cuando los dígitos no se leen', () => {
    const parsed = parseCertificateText(
      'TRES HECTAREAS, NOVENTA AREAS, CINCUENTA Y DOS PUNTO DOSCIENTOS NOVENTA Y UNO CENTIAREAS',
    );
    expect(parsed.superficie).toBe('3-90-52.291');
  });
});
