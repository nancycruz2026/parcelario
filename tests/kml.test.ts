import { XMLParser } from 'fast-xml-parser';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { buildDescription, buildKmz, validateKml, type KmlParcel } from '../src/lib/kml';

const ring = [
  { lon: -100.39, lat: 20.58 },
  { lon: -100.389, lat: 20.58 },
  { lon: -100.389, lat: 20.581 },
  { lon: -100.39, lat: 20.581 },
];

function parcel(overrides: Partial<KmlParcel> = {}): KmlParcel {
  return {
    docType: 'certificado',
    numeroDocumento: '000123456789',
    numeroParcela: '317',
    zona: 'Z-07',
    poligono: 'P2/2',
    titular: 'María Elena Hernández Ruiz',
    superficie: '10-20-32.230',
    ejido: 'El Salitre',
    municipio: 'Querétaro',
    estado: 'Querétaro',
    fillHex: '#FF80C0',
    borderHex: '#000000',
    ring,
    label: { lon: -100.3895, lat: 20.5805 },
    ...overrides,
  };
}

const expectedDescription = [
  '<b>Número de Certificado:</b> 000123456789',
  '<b>Número de Parcela:</b> 317 Z-07 P2/2',
  '<b>Nombre del Titular:</b> María Elena Hernández Ruiz',
  '<b>Superficie:</b> 10.203223 ha (10-20-32.230)',
  '<b>Ejido:</b> El Salitre',
  '<b>Municipio:</b> Querétaro, Querétaro',
].join('<br/>');

describe('KMZ', () => {
  it('arma la descripción corta, en orden y sin tabla', () => {
    expect(buildDescription(parcel())).toBe(expectedDescription);
    expect(buildDescription(parcel({ docType: 'titulo' }))).toContain('<b>Número de Título:</b> 000123456789');
    expect(buildDescription(parcel())).not.toContain('<b>Zona:</b>');
    expect(buildDescription(parcel())).not.toContain('<table');
  });

  it('empaqueta doc.kml válido en la raíz, con una sola etiqueta del número', async () => {
    const built = await buildKmz(parcel());
    expect(built.filename).toBe('Parcela No. 317.kmz');
    expect(validateKml(built.kml)).toEqual({ ok: true });

    const zip = await JSZip.loadAsync(built.bytes);
    const names = Object.keys(zip.files);
    expect(names).toEqual(['doc.kml']);
    const kml = await zip.file('doc.kml')!.async('string');
    expect(kml).toContain('<name>Parcela No. 317</name>');
    expect(kml.match(/<name>317<\/name>/g)).toHaveLength(1);
    expect(kml).toContain('<Placemark id="poligono">\n      <name></name>');
    expect(kml).toContain(expectedDescription);
    expect(kml.match(new RegExp(expectedDescription.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))).toHaveLength(2);
    expect(kml).toContain('<color>4dC080FF</color>');
    expect(kml).toContain('<color>ff000000</color>');
    expect(kml).toContain('<width>1.5</width>');
    expect(kml).toContain('<scale>0</scale>');
    expect(kml).toContain('<color>ffffffff</color>');
    expect(kml).toContain('<scale>1.2</scale>');
    expect(kml).toContain('<minLodPixels>96</minLodPixels>');
    expect(kml).not.toContain('<table');
    expect(kml).not.toContain('<b>Zona:</b>');

    const first = kml.match(/<coordinates>\s*([^<]+)/);
    const lines = first?.[1].trim().split(/\s+/) ?? [];
    expect(lines[0]).toBe(lines[lines.length - 1]);

    const parser = new XMLParser({ ignoreAttributes: false });
    const doc = parser.parse(kml) as { kml: { Document: { Placemark: unknown[] } } };
    expect(doc.kml.Document.Placemark).toHaveLength(2);
  });

  it('usa Número de Título cuando el documento es título de propiedad', async () => {
    const built = await buildKmz(parcel({ docType: 'titulo', borderHex: '#123A6B' }));
    expect(built.kml).toContain('<b>Número de Título:</b> 000123456789');
    expect(built.kml).not.toContain('Número de Certificado');
    expect(built.kml).toContain('<color>ff6b3a12</color>');
  });
});
