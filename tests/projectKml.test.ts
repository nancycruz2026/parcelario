import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { buildKmz } from '../src/lib/kml';
import { parseParcelKml } from '../src/lib/kmlImport';
import { buildProjectKmz } from '../src/lib/projectKml';
import type { Project, ProjectParcel } from '../src/types';

const ringA = [
  { lon: -100.39, lat: 20.588 },
  { lon: -100.388, lat: 20.588 },
  { lon: -100.388, lat: 20.59 },
  { lon: -100.39, lat: 20.59 },
];
const ringB = [
  { lon: -100.388, lat: 20.588 },
  { lon: -100.386, lat: 20.588 },
  { lon: -100.386, lat: 20.59 },
  { lon: -100.388, lat: 20.59 },
];

function parcel(overrides: Partial<ProjectParcel>): ProjectParcel {
  return {
    id: overrides.id || 'p',
    numeroParcela: '317',
    docType: 'certificado',
    numeroDocumento: '000123456789',
    zona: 'Z-07',
    poligono: 'P2/2',
    titular: 'María Elena Hernández Ruiz',
    superficie: '10-20-32.230',
    declaredM2: 102032.23,
    computedM2: 102000,
    ejido: 'El Salitre',
    municipio: 'Querétaro',
    estado: 'Querétaro',
    fillHex: '#FF80C0',
    grupo: 'Montehermoso',
    ring: ringA,
    label: { lon: -100.389, lat: 20.589 },
    ...overrides,
  };
}

function project(overrides: Partial<Project> = {}): Project {
  return {
    id: 'proy',
    name: 'Gran Proyecto Montehermoso',
    groupBy: 'ejido',
    useGroupColors: false,
    groupColors: { 'El Salitre': '#3D8BFF', 'La Laja': '#F07A28' },
    showOutline: true,
    parcels: [
      parcel({ id: 'a', numeroParcela: '317', fillHex: '#FF80C0', ejido: 'El Salitre', ring: ringA }),
      parcel({
        id: 'b',
        numeroParcela: '318',
        fillHex: '#2FBF71',
        ejido: 'La Laja',
        ring: ringB,
        label: { lon: -100.387, lat: 20.589 },
        titular: 'Juan Pérez',
      }),
    ],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe('KMZ de proyecto', () => {
  it('junta las parcelas en carpetas, conserva el relleno y agrega el contorno', async () => {
    const built = await buildProjectKmz(project());
    expect(built.filename).toBe('Gran Proyecto Montehermoso.kmz');
    expect(built.outline).toBe(true);
    const zip = await JSZip.loadAsync(built.bytes);
    expect(Object.keys(zip.files)).toEqual(['doc.kml']);
    const kml = await zip.file('doc.kml')!.async('string');
    expect(kml).toContain('<name>Gran Proyecto Montehermoso</name>');
    expect(kml.match(/<Folder>/g)).toHaveLength(2);
    expect(kml).toContain('<name>El Salitre</name>');
    expect(kml).toContain('<name>La Laja</name>');
    expect(kml).toContain('<color>4dC080FF</color>');
    expect(kml).toContain('<color>4d71bf2f</color>');
    expect(kml.match(/<color>ff000000<\/color>/g)?.length).toBeGreaterThanOrEqual(2);
    expect(kml).toContain('<width>1.5</width>');
    expect(kml.match(/<name>317<\/name>/g)).toHaveLength(1);
    expect(kml.match(/<name>318<\/name>/g)).toHaveLength(1);
    expect(kml).toContain('<scale>1.2</scale>');
    expect(kml).toContain('<scale>0</scale>');
    expect(kml).toContain('<minLodPixels>96</minLodPixels>');
    expect(kml).toContain('<name>Contorno general del proyecto</name>');
    expect(kml).toContain('<fill>0</fill>');
    expect(kml).toContain('<b>Número de Certificado:</b> 000123456789');
    expect(kml).toContain('<b>Superficie:</b> 10.203223 ha (10-20-32.230)');
    expect(kml).not.toContain('<table');
  });

  it('usa el color del grupo cuando se lo pides', async () => {
    const built = await buildProjectKmz(project({ useGroupColors: true }));
    expect(built.kml).toContain('<color>4dff8b3d</color>');
    expect(built.kml).toContain('<color>4d287af0</color>');
    expect(built.kml).not.toContain('4dC080FF');
  });

  it('lee de vuelta un KMZ individual', async () => {
    const built = await buildKmz({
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
      ring: ringA,
      label: { lon: -100.389, lat: 20.589 },
    });
    const zip = await JSZip.loadAsync(built.bytes);
    const parcels = parseParcelKml(await zip.file('doc.kml')!.async('string'));
    expect(parcels).toHaveLength(1);
    expect(parcels[0].numeroParcela).toBe('317');
    expect(parcels[0].zona).toBe('Z-07');
    expect(parcels[0].poligono).toBe('P2/2');
    expect(parcels[0].titular).toBe('María Elena Hernández Ruiz');
    expect(parcels[0].ejido).toBe('El Salitre');
    expect(parcels[0].municipio).toBe('Querétaro');
    expect(parcels[0].estado).toBe('Querétaro');
    expect(parcels[0].superficie).toBe('10-20-32.230');
    expect(parcels[0].fillHex).toBe('#FF80C0');
    expect(parcels[0].ring.length).toBeGreaterThanOrEqual(4);
  });
});
