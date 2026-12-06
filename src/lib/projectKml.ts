import { XMLValidator } from 'fast-xml-parser';
import JSZip from 'jszip';
import { kmlColor } from './colors';
import { buildDescription, closeRing, type LonLat } from './kml';
import { effectiveFill, groupKey } from './project';
import { formatHaFromM2 } from './superficie';
import type { Project, ProjectParcel } from '../types';
import { dissolveParcels, type OutlinePart } from './union';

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

function fmt(n: number): string {
  return n.toFixed(8);
}

function coord(point: LonLat): string {
  return `${fmt(point.lon)},${fmt(point.lat)},0`;
}

function bbox(ring: LonLat[]): { north: number; south: number; east: number; west: number } {
  const lats = ring.map((point) => point.lat);
  const lons = ring.map((point) => point.lon);
  const south = Math.min(...lats);
  const north = Math.max(...lats);
  const west = Math.min(...lons);
  const east = Math.max(...lons);
  const padLat = Math.max((north - south) * 0.05, 0.0003);
  const padLon = Math.max((east - west) * 0.05, 0.0003);
  return { north: north + padLat, south: south - padLat, east: east + padLon, west: west - padLon };
}

function clockwise(ring: LonLat[]): LonLat[] {
  const closed = closeRing(ring);
  const open = closed.slice(0, -1).reverse();
  return [...open, open[0]];
}

function linearRing(ring: LonLat[], ccw: boolean): string {
  const closed = ccw ? closeRing(ring) : clockwise(ring);
  return `<LinearRing><coordinates>${closed.map(coord).join(' ')}</coordinates></LinearRing>`;
}

function polygonXml(part: OutlinePart): string {
  const holes = part.holes
    .map((hole) => `<innerBoundaryIs>${linearRing(hole, false)}</innerBoundaryIs>`)
    .join('');
  return `<Polygon><altitudeMode>clampToGround</altitudeMode><outerBoundaryIs>${linearRing(part.outer, true)}</outerBoundaryIs>${holes}</Polygon>`;
}

function parcelXml(parcel: ProjectParcel, fillHex: string, index: number): string {
  const description = buildDescription(parcel);
  const fill = kmlColor(fillHex, '4d');
  const closed = closeRing(parcel.ring);
  const box = bbox(closed);
  const body = `<Placemark id="poligono-${index}">
      <name></name>
      <description><![CDATA[${cdata(description)}]]></description>
      <Style>
        <LabelStyle><scale>0</scale></LabelStyle>
        <LineStyle><color>ff000000</color><width>1.5</width></LineStyle>
        <PolyStyle><color>${fill}</color><fill>1</fill><outline>1</outline></PolyStyle>
      </Style>
      ${polygonXml({ outer: parcel.ring, holes: [] })}
    </Placemark>
    <Placemark id="etiqueta-${index}">
      <name>${escapeXml(parcel.numeroParcela.trim())}</name>
      <description><![CDATA[${cdata(description)}]]></description>
      <Region>
        <LatLonAltBox>
          <north>${fmt(box.north)}</north>
          <south>${fmt(box.south)}</south>
          <east>${fmt(box.east)}</east>
          <west>${fmt(box.west)}</west>
        </LatLonAltBox>
        <Lod><minLodPixels>96</minLodPixels></Lod>
      </Region>
      <Style>
        <IconStyle><scale>0</scale></IconStyle>
        <LabelStyle><color>ffffffff</color><scale>1.2</scale></LabelStyle>
      </Style>
      <Point><altitudeMode>clampToGround</altitudeMode><coordinates>${coord(parcel.label)}</coordinates></Point>
    </Placemark>`;
  return body;
}

function outlineXml(name: string, parts: OutlinePart[], squareMeters: number): string {
  const description = [
    `<b>Contorno general del proyecto:</b> ${escapeHtml(name.trim())}`,
    `<b>Superficie:</b> ${escapeHtml(formatHaFromM2(squareMeters))} ha`,
  ].join('<br/>');
  const geometry = parts.length === 1 ? polygonXml(parts[0]) : `<MultiGeometry>${parts.map(polygonXml).join('')}</MultiGeometry>`;
  return `<Placemark id="contorno">
      <name>Contorno general del proyecto</name>
      <description><![CDATA[${cdata(description)}]]></description>
      <Style>
        <LabelStyle><scale>0</scale></LabelStyle>
        <LineStyle><color>ff000000</color><width>1.5</width></LineStyle>
        <PolyStyle><fill>0</fill><outline>1</outline></PolyStyle>
      </Style>
      ${geometry}
    </Placemark>`;
}

export function projectFileName(name: string): string {
  const clean = name.trim().replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ') || 'Proyecto';
  return `${clean}.kmz`;
}

export function buildProjectKml(project: Project): { kml: string; outline: boolean } {
  const groups = new Map<string, ProjectParcel[]>();
  for (const parcel of project.parcels) {
    const key = project.groupBy === 'none' ? '' : groupKey(project, parcel);
    const list = groups.get(key) ?? [];
    list.push(parcel);
    groups.set(key, list);
  }
  const orderedKeys = [...groups.keys()].sort((a, b) => a.localeCompare(b, 'es-MX'));
  let index = 0;
  const bodies = orderedKeys.map((key) => {
    const parcels = groups.get(key) ?? [];
    const marks = parcels
      .map((parcel) => {
        const xml = parcelXml(parcel, effectiveFill(project, parcel), index);
        index += 1;
        return xml;
      })
      .join('\n');
    if (project.groupBy === 'none') return marks;
    return `<Folder><name>${escapeXml(key)}</name>\n${marks}\n</Folder>`;
  });

  let outline = false;
  let contour = '';
  if (project.showOutline && project.parcels.length) {
    const dissolved = dissolveParcels(project.parcels.map((parcel) => parcel.ring));
    if (dissolved) {
      outline = true;
      contour = outlineXml(project.name, dissolved.parts, dissolved.squareMeters);
    }
  }

  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(project.name.trim())}</name>
    ${bodies.join('\n')}
    ${contour}
  </Document>
</kml>
`;
  const validation = XMLValidator.validate(kml);
  if (validation !== true) throw new Error('El KML del proyecto no es XML válido.');
  return { kml, outline };
}

export async function buildProjectKmz(project: Project): Promise<{ filename: string; bytes: Uint8Array; kml: string; outline: boolean }> {
  const { kml, outline } = buildProjectKml(project);
  const zip = new JSZip();
  zip.file('doc.kml', kml);
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return { filename: projectFileName(project.name), bytes, kml, outline };
}
