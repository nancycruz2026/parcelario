import type { ParsedDocument } from '../types';
import { parseSuperficie } from './superficie';
import { parseVertexTable } from './vertices';

const BREAK_LABELS = [
  'Número de certificado',
  'Numero de certificado',
  'Número de título',
  'Numero de titulo',
  'Número de titulo',
  'Título de propiedad',
  'Titulo de propiedad',
  'Certificado parcelario',
  'Número de parcela',
  'Numero de parcela',
  'Nombre del titular',
  'Titular',
  'Propietario',
  'Superficie',
  'Polígono',
  'Poligono',
  'Municipio',
  'Estado',
  'Ejido',
  'Núcleo agrario',
  'Nucleo agrario',
  'Comunidad',
  'Zona',
  'Vértice',
  'Vertice',
  'Cuadro de construcción',
  'Cuadro de construccion',
];

function insertBreaks(text: string): string {
  let next = text;
  for (const label of BREAK_LABELS) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    next = next.replace(new RegExp(`([^\\n])[ \\t]+(${escaped})\\b`, 'gi'), '$1\n$2');
  }
  return next;
}

function firstMatch(text: string, patterns: RegExp[]): string | undefined {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return undefined;
}

function clean(value: string | undefined, max: number): string | undefined {
  if (!value) return undefined;
  const text = value.replace(/[|]+/g, ' ').replace(/\s+/g, ' ').replace(/[.,;:]+$/, '').trim();
  if (text.length < 2 || text.length > max) return undefined;
  return text;
}

export function normalizeZona(value: string): string {
  const token = value.trim().split(/\s+/)[0]?.replace(/[.,;:]+$/, '') ?? '';
  const compact = token.replace(/\s+/g, '');
  const code = compact.match(/^(?:Z-?)?([0-9Oo]{1,3})([A-Za-z])?$/);
  if (!code) return token;
  const digits = code[1].replace(/[Oo]/g, '0').replace(/^0+(?=\d)/, '');
  const padded = digits.length === 1 ? `0${digits}` : digits;
  return `Z-${padded}${code[2] ?? ''}`;
}

export function normalizePoligono(value: string): string {
  const token = value.trim().split(/\s{2,}|\t/)[0]?.trim().replace(/[.,;:]+$/, '') ?? '';
  const compact = token.replace(/\s+/g, '');
  const slashed = compact.match(/^(P)?(\d+)\/(\d+)$/i);
  if (slashed) return `P${slashed[2]}/${slashed[3]}`;
  return compact || token;
}

export function parseCertificateText(raw: string): ParsedDocument {
  const text = insertBreaks(raw.replace(/\r/g, '').replace(/[‐‑‒–—]/g, '-'));
  const found: string[] = [];
  const result: ParsedDocument = { vertices: [], found, missing: [] };

  if (/t[ií]tulo\s+de\s+propiedad/i.test(text)) {
    result.docType = 'titulo';
    found.push('tipo de documento');
  } else if (/certificado/i.test(text)) {
    result.docType = 'certificado';
    found.push('tipo de documento');
  }

  const numero = firstMatch(text, [
    /(?:n[uú]mero\s+de\s+(?:certificado|t[ií]tulo)|(?:certificado|t[ií]tulo)\s*(?:n[uú]m(?:ero)?|no\.?))\s*[:.#-]?\s*([A-Z0-9][A-Z0-9\-/]{2,})/i,
    /(?:^|\n)\s*folio(?:\s+(?:real|agrario))?\s*[:.#-]?\s*([A-Z0-9][A-Z0-9\-/]{2,})/im,
  ]);
  if (numero) {
    result.numeroDocumento = numero;
    found.push(result.docType === 'titulo' ? 'número de título' : 'número de certificado');
  }

  const parcela = firstMatch(text, [
    /(?:^|\n)\s*(?:n[uú]mero\s+de\s+)?parcela\b\s*(?:n[uú]m(?:ero)?|no\.?)?\s*[:.#-]?\s*(\d{1,6}[A-Za-z]?)/i,
  ]);
  if (parcela) {
    result.numeroParcela = parcela;
    found.push('número de parcela');
  }

  const zona = clean(firstMatch(text, [/(?:^|\n)\s*zona\b\s*[:.#-]?\s*([^\n]+)/i]), 24);
  if (zona) {
    result.zona = normalizeZona(zona);
    found.push('zona');
  }

  const poligono = clean(firstMatch(text, [/(?:^|\n)\s*pol[ií]gono\b\s*[:.#-]?\s*([^\n]+)/i]), 24);
  if (poligono) {
    result.poligono = normalizePoligono(poligono);
    found.push('polígono');
  }

  const titular = clean(
    firstMatch(text, [/(?:^|\n)\s*(?:nombre\s+del\s+titular|titular|propietario|poseedor)\b\s*[:.#-]?\s*([^\n]+)/i]),
    90,
  );
  if (titular) {
    result.titular = titular;
    found.push('nombre del titular');
  }

  const superficie = firstMatch(text, [
    /superficie\b\s*[:.#-]?\s*(\d+\s*-\s*\d+\s*-\s*\d+(?:[.,]\d+)?)/i,
    /superficie\b\s*[:.#-]?\s*(\d+\s*(?:ha|has|hectáreas?|hectareas?)\s+\d+\s*(?:a|as|áreas?|areas?)\s+\d+(?:[.,]\d+)?)/i,
  ]);
  if (superficie) {
    const parsed = parseSuperficie(superficie);
    result.superficie = parsed ? parsed.canonical : superficie.replace(/\s/g, '');
    found.push('superficie');
  }

  const ejido = clean(
    firstMatch(text, [/(?:^|\n)\s*(?:ejido|n[uú]cleo\s+agrario|comunidad)\b\s*[:.#-]?\s*([^\n]+)/i]),
    80,
  );
  if (ejido) {
    result.ejido = ejido;
    found.push('ejido');
  }

  const municipio = clean(firstMatch(text, [/(?:^|\n)\s*municipio\b\s*[:.#-]?\s*([^\n]+)/i]), 60);
  if (municipio) {
    result.municipio = municipio;
    found.push('municipio');
  }

  const estado = clean(firstMatch(text, [/(?:^|\n)\s*estado\b\s*[:.#-]?\s*([^\n]+)/i]), 40);
  if (estado) {
    result.estado = estado;
    found.push('estado');
  }

  result.vertices = parseVertexTable(text);
  if (result.vertices.length) found.push(`${result.vertices.length} vértices`);

  const checks: [boolean, string][] = [
    [Boolean(result.numeroDocumento), result.docType === 'titulo' ? 'número de título' : 'número de certificado'],
    [Boolean(result.numeroParcela), 'número de parcela'],
    [Boolean(result.zona), 'zona'],
    [Boolean(result.poligono), 'polígono'],
    [Boolean(result.titular), 'nombre del titular'],
    [Boolean(result.superficie), 'superficie'],
    [Boolean(result.ejido), 'ejido'],
    [Boolean(result.municipio), 'municipio'],
    [Boolean(result.estado), 'estado'],
    [result.vertices.length >= 3, 'tabla de vértices'],
  ];
  result.missing = checks.filter(([ok]) => !ok).map(([, name]) => name);
  return result;
}

export function parseSummary(parsed: ParsedDocument): string {
  const got = parsed.found.length ? parsed.found.join(', ') : 'nada con seguridad';
  const miss = parsed.missing.length ? ` No encontré: ${parsed.missing.join(', ')}.` : '';
  return `Encontré: ${got}.${miss} Revisa y corrige todo antes de generar el KMZ: el reconocimiento puede equivocarse.`;
}
