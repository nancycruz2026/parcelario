import { XMLValidator } from 'fast-xml-parser';
import JSZip from 'jszip';
import { kmlColor } from './colors';
import { superficieLine } from './superficie';

export type LonLat = { lon: number; lat: number };

export type KmlParcel = {
  docType: 'certificado' | 'titulo';
  numeroDocumento: string;
  numeroParcela: string;
  zona: string;
  poligono: string;
  titular: string;
  superficie: string;
  ejido: string;
  municipio: string;
  estado: string;
  fillHex: string;
  borderHex: string;
  ring: LonLat[];
  label: LonLat;
};

export function kmzFilename(parcelNumber: string): string {
  return `${documentName(parcelNumber)}.kmz`;
}

export function documentName(parcelNumber: string): string {
  const n = parcelNumber.trim().replace(/[\\/:*?"<>|]/g, '-');
  return `Parcela No. ${n}`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function cdata(value: string): string {
  return value.replaceAll(']]>', ']]]]><![CDATA[>');
}

export function buildDescription(p: Pick<
  KmlParcel,
  | 'docType'
  | 'numeroDocumento'
  | 'numeroParcela'
  | 'zona'
  | 'poligono'
  | 'titular'
  | 'superficie'
  | 'ejido'
  | 'municipio'
  | 'estado'
>): string {
  const numLabel = p.docType === 'titulo' ? 'Número de Título' : 'Número de Certificado';
  const parcela = [p.numeroParcela, p.zona, p.poligono].map((part) => part.trim()).filter(Boolean).join(' ');
  const municipio = [p.municipio, p.estado].map((part) => part.trim()).filter(Boolean).join(', ');
  const superficie = p.superficie.trim() ? superficieLine(p.superficie) : '';
  return [
    `<b>${numLabel}:</b> ${escapeHtml(p.numeroDocumento.trim())}`,
    `<b>Número de Parcela:</b> ${escapeHtml(parcela)}`,
    `<b>Nombre del Titular:</b> ${escapeHtml(p.titular.trim())}`,
    `<b>Superficie:</b> ${escapeHtml(superficie)}`,
    `<b>Ejido:</b> ${escapeHtml(p.ejido.trim())}`,
    `<b>Municipio:</b> ${escapeHtml(municipio)}`,
  ].join('<br/>');
}

function fmt(n: number): string {
  return n.toFixed(8);
}

function coord(p: LonLat): string {
  return `${fmt(p.lon)},${fmt(p.lat)},0`;
}

function same(a: LonLat, b: LonLat): boolean {
  return Math.abs(a.lon - b.lon) < 1e-12 && Math.abs(a.lat - b.lat) < 1e-12;
}

/** Outer rings in KML are counter-clockwise and explicitly closed. */
export function closeRing(ring: LonLat[]): LonLat[] {
  const open = ring.length >= 2 && same(ring[0], ring[ring.length - 1]) ? ring.slice(0, -1) : ring.slice();
  if (open.length < 3) throw new Error('Se necesitan al menos tres vértices.');
  let sum = 0;
  for (let i = 0; i < open.length; i += 1) {
    const j = (i + 1) % open.length;
    sum += open[i].lon * open[j].lat - open[j].lon * open[i].lat;
  }
  const ordered = sum < 0 ? [...open].reverse() : open;
  return [...ordered, ordered[0]];
}

function bbox(ring: LonLat[]): { north: number; south: number; east: number; west: number } {
  const lats = ring.map((p) => p.lat);
  const lons = ring.map((p) => p.lon);
  const south = Math.min(...lats);
  const north = Math.max(...lats);
  const west = Math.min(...lons);
  const east = Math.max(...lons);
  const padLat = Math.max((north - south) * 0.05, 0.0003);
  const padLon = Math.max((east - west) * 0.05, 0.0003);
  return { north: north + padLat, south: south - padLat, east: east + padLon, west: west - padLon };
}

export function validateKml(kml: string): { ok: true } | { ok: false; error: string } {
  const result = XMLValidator.validate(kml);
  if (result === true) return { ok: true };
  return { ok: false, error: 'El KML no es XML válido.' };
}

export function buildKml(parcel: KmlParcel): string {
  const name = documentName(parcel.numeroParcela);
  const description = buildDescription(parcel);
  const fill = kmlColor(parcel.fillHex, '4d');
  const border = kmlColor(parcel.borderHex, 'ff');
  const closed = closeRing(parcel.ring);
  const box = bbox(closed);
  const coordinates = closed.map(coord).join('\n              ');
  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(name)}</name>
    <Style id="parcela">
      <LabelStyle>
        <scale>0</scale>
      </LabelStyle>
      <LineStyle>
        <color>${border}</color>
        <width>1.5</width>
      </LineStyle>
      <PolyStyle>
        <color>${fill}</color>
        <fill>1</fill>
        <outline>1</outline>
      </PolyStyle>
    </Style>
    <Style id="etiqueta">
      <IconStyle>
        <scale>0</scale>
      </IconStyle>
      <LabelStyle>
        <color>ffffffff</color>
        <scale>1.2</scale>
      </LabelStyle>
    </Style>
    <Placemark id="poligono">
      <name></name>
      <description><![CDATA[${cdata(description)}]]></description>
      <styleUrl>#parcela</styleUrl>
      <Polygon>
        <altitudeMode>clampToGround</altitudeMode>
        <outerBoundaryIs>
          <LinearRing>
            <coordinates>
              ${coordinates}
            </coordinates>
          </LinearRing>
        </outerBoundaryIs>
      </Polygon>
    </Placemark>
    <Placemark id="etiqueta">
      <name>${escapeXml(parcel.numeroParcela.trim())}</name>
      <description><![CDATA[${cdata(description)}]]></description>
      <Region>
        <LatLonAltBox>
          <north>${fmt(box.north)}</north>
          <south>${fmt(box.south)}</south>
          <east>${fmt(box.east)}</east>
          <west>${fmt(box.west)}</west>
        </LatLonAltBox>
        <Lod>
          <minLodPixels>96</minLodPixels>
        </Lod>
      </Region>
      <styleUrl>#etiqueta</styleUrl>
      <Point>
        <altitudeMode>clampToGround</altitudeMode>
        <coordinates>${coord(parcel.label)}</coordinates>
      </Point>
    </Placemark>
  </Document>
</kml>
`;
  const validation = validateKml(kml);
  if (!validation.ok) throw new Error(validation.error);
  return kml;
}

export async function buildKmz(parcel: KmlParcel): Promise<{ filename: string; bytes: Uint8Array; kml: string }> {
  const kml = buildKml(parcel);
  const zip = new JSZip();
  zip.file('doc.kml', kml);
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return { filename: kmzFilename(parcel.numeroParcela), bytes, kml };
}
