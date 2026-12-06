import { XMLParser } from 'fast-xml-parser';
import JSZip from 'jszip';
import { newId } from './ids';
import { labelForRing } from './project';
import { parseSuperficie } from './superficie';
import type { DocType, ProjectParcel } from '../types';
import { geodesicAreaM2 } from './union';

type Xml = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: false,
});

export function kmlToHex(color: string): string | null {
  const value = color.trim();
  if (!/^[0-9a-fA-F]{6,8}$/.test(value)) return null;
  const hex = value.length === 8 ? value : `ff${value}`;
  const blue = hex.slice(2, 4);
  const green = hex.slice(4, 6);
  const red = hex.slice(6, 8);
  return `#${red}${green}${blue}`.toUpperCase();
}

function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value == null || value === '') return [];
  return Array.isArray(value) ? value : [value];
}

function textOf(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (value && typeof value === 'object' && '#text' in value) return textOf((value as { '#text': unknown })['#text']);
  return '';
}

function first(value: unknown): Xml | null {
  const item = asArray(value as Xml | Xml[])[0];
  return item && typeof item === 'object' ? item : null;
}

function attr(node: Xml, name: string): string {
  const value = node[`@_${name}`];
  return typeof value === 'string' ? value : '';
}

type StyleInfo = { fill: string | null; fillOff: boolean };

function readStyle(style: Xml): StyleInfo {
  const poly = first(style.PolyStyle);
  const fillFlag = textOf(poly?.fill).trim();
  return {
    fill: kmlToHex(textOf(poly?.color)),
    fillOff: fillFlag === '0',
  };
}

function collectStyles(node: unknown, styles: Map<string, StyleInfo>, maps: Map<string, string>) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectStyles(item, styles, maps);
    return;
  }
  const obj = node as Xml;
  for (const style of asArray(obj.Style as Xml | Xml[])) {
    if (!style || typeof style !== 'object') continue;
    const id = attr(style, 'id');
    if (!id) continue;
    const info = readStyle(style);
    styles.set(id, info);
    styles.set(`#${id}`, info);
  }
  for (const map of asArray(obj.StyleMap as Xml | Xml[])) {
    if (!map || typeof map !== 'object') continue;
    const id = attr(map, 'id');
    const normal = asArray(map.Pair as Xml | Xml[]).find((pair) => textOf(pair?.key).trim() === 'normal');
    const url = textOf(normal?.styleUrl).trim();
    if (id && url) {
      maps.set(id, url);
      maps.set(`#${id}`, url);
    }
  }
  for (const key of ['Document', 'Folder', 'kml']) collectStyles(obj[key], styles, maps);
}

function resolveMaps(styles: Map<string, StyleInfo>, maps: Map<string, string>) {
  for (const [id, url] of maps) {
    const target = styles.get(url) || styles.get(url.replace(/^.*#/, '#'));
    if (target) styles.set(id, target);
  }
}

function styleOf(placemark: Xml, styles: Map<string, StyleInfo>): StyleInfo {
  const inline = first(placemark.Style);
  if (inline) return readStyle(inline);
  const url = textOf(placemark.styleUrl).trim();
  return styles.get(url) || styles.get(url.replace(/^.*#/, '#')) || { fill: null, fillOff: false };
}

export function parseCoordinateText(raw: string): { lon: number; lat: number }[] {
  const points: { lon: number; lat: number }[] = [];
  for (const token of raw.trim().split(/\s+/)) {
    if (!token) continue;
    const [firstPart, secondPart] = token.split(',');
    const a = Number(firstPart);
    const b = Number(secondPart);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const swapped = Math.abs(a) <= 90 && Math.abs(b) > 90;
    points.push(swapped ? { lon: b, lat: a } : { lon: a, lat: b });
  }
  return points;
}

function openRing(points: { lon: number; lat: number }[]): { lon: number; lat: number }[] {
  if (points.length < 2) return points;
  const start = points[0];
  const end = points[points.length - 1];
  if (Math.abs(start.lon - end.lon) < 1e-10 && Math.abs(start.lat - end.lat) < 1e-10) return points.slice(0, -1);
  return points;
}

function ringsOf(placemark: Xml): { lon: number; lat: number }[][] {
  const polygons = [
    ...asArray(placemark.Polygon as Xml | Xml[]),
    ...asArray(placemark.MultiGeometry as Xml | Xml[]).flatMap((multi) => asArray(multi?.Polygon as Xml | Xml[])),
  ];
  return polygons
    .map((poly) => {
      const ring = first(first(poly.outerBoundaryIs)?.LinearRing);
      return openRing(parseCoordinateText(textOf(ring?.coordinates)));
    })
    .filter((ring) => ring.length >= 3);
}

function pointOf(placemark: Xml): { lon: number; lat: number } | null {
  const ring = first(placemark.Point);
  return parseCoordinateText(textOf(ring?.coordinates))[0] ?? null;
}

type RawMark = {
  name: string;
  description: string;
  fill: string | null;
  fillOff: boolean;
  rings: { lon: number; lat: number }[][];
  point: { lon: number; lat: number } | null;
};

function walk(node: unknown, styles: Map<string, StyleInfo>, out: RawMark[]) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) walk(item, styles, out);
    return;
  }
  const obj = node as Xml;
  for (const placemark of asArray(obj.Placemark as Xml | Xml[])) {
    if (!placemark || typeof placemark !== 'object') continue;
    const style = styleOf(placemark, styles);
    out.push({
      name: textOf(placemark.name).trim(),
      description: textOf(placemark.description).trim(),
      fill: style.fill,
      fillOff: style.fillOff,
      rings: ringsOf(placemark),
      point: pointOf(placemark),
    });
  }
  for (const key of ['Document', 'Folder', 'kml']) walk(obj[key], styles, out);
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function unescapeHtml(value: string): string {
  return value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").trim();
}

function descriptionFields(html: string): Map<string, string> {
  const fields = new Map<string, string>();
  const pattern = /<b>\s*([^<:]+):\s*<\/b>\s*([^<]*)/gi;
  for (const match of html.matchAll(pattern)) {
    fields.set(fold(match[1]), unescapeHtml(match[2]));
  }
  return fields;
}

function splitParcela(value: string): { numero: string; zona: string; poligono: string } {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { numero: '', zona: '', poligono: '' };
  const zona = parts.find((part, index) => index > 0 && /^Z-?\d+/i.test(part)) || '';
  const poligono = parts.find((part, index) => index > 0 && /^P\d+\//i.test(part)) || '';
  return { numero: parts[0], zona, poligono };
}

function parcelNumberFromName(name: string): string {
  const match = name.trim().match(/^parcela\s+no\.?\s+(.+)$/i);
  return (match?.[1] || name).trim();
}

function fieldsToParcel(mark: RawMark, ring: { lon: number; lat: number }[], labelName: string): ProjectParcel {
  const fields = descriptionFields(mark.description);
  const docType: DocType = fields.has('numero de titulo') ? 'titulo' : 'certificado';
  const numeroDocumento = fields.get(docType === 'titulo' ? 'numero de titulo' : 'numero de certificado') || '';
  const parcela = splitParcela(fields.get('numero de parcela') || '');
  const numero = parcela.numero || parcelNumberFromName(labelName);
  const superficieRaw = fields.get('superficie') || '';
  const parenthetical = superficieRaw.match(/\(([^)]+)\)/)?.[1] || '';
  const parsed = parseSuperficie(parenthetical || superficieRaw);
  const hectares = superficieRaw.match(/([\d.]+)\s*ha/i);
  const declaredM2 = parsed?.squareMeters ?? (hectares ? Number(hectares[1]) * 10000 : null);
  const municipioRaw = fields.get('municipio') || '';
  const [municipio, estado = ''] = municipioRaw.split(',').map((part) => part.trim());
  const label = labelForRing(ring);
  return {
    id: newId(),
    numeroParcela: numero,
    docType,
    numeroDocumento,
    zona: parcela.zona,
    poligono: parcela.poligono,
    titular: fields.get('nombre del titular') || '',
    superficie: parsed?.canonical || superficieRaw,
    declaredM2: declaredM2 != null && Number.isFinite(declaredM2) ? declaredM2 : null,
    computedM2: geodesicAreaM2(ring),
    ejido: fields.get('ejido') || '',
    municipio: municipio || '',
    estado,
    fillHex: mark.fill || '#FF80C0',
    grupo: fields.get('nombre del titular') || '',
    ring,
    label,
  };
}

export function parseParcelKml(kml: string): ProjectParcel[] {
  const document = parser.parse(kml) as Xml;
  const styles = new Map<string, StyleInfo>();
  const maps = new Map<string, string>();
  collectStyles(document, styles, maps);
  resolveMaps(styles, maps);
  const marks: RawMark[] = [];
  walk(document, styles, marks);
  const points = marks.filter((mark) => mark.point && mark.name);
  const parcels: ProjectParcel[] = [];
  for (const mark of marks) {
    if (mark.fillOff || /contorno general/i.test(mark.name)) continue;
    for (const ring of mark.rings) {
      const paired = points.find((point) => point.description && point.description === mark.description && point.name);
      const labelName = mark.name || paired?.name || '';
      parcels.push(fieldsToParcel(mark, ring, labelName));
    }
  }
  return parcels;
}

export async function parcelsFromFile(file: Blob & { name?: string }): Promise<ProjectParcel[]> {
  const name = (file.name || '').toLowerCase();
  const type = file.type || '';
  const isKmz = name.endsWith('.kmz') || type.includes('kmz') || type.includes('zip');
  let kml = '';
  if (isKmz) {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const preferred = zip.file('doc.kml') || zip.file(/\.kml$/i).find((entry) => !entry.name.startsWith('__MACOSX'));
    if (!preferred) throw new Error(`No encontré un KML dentro de ${file.name || 'ese archivo'}.`);
    kml = await preferred.async('string');
  } else {
    kml = await file.text();
  }
  const parcels = parseParcelKml(kml);
  if (!parcels.length) throw new Error(`${file.name || 'Ese archivo'} no trae polígonos de parcelas.`);
  return parcels;
}
