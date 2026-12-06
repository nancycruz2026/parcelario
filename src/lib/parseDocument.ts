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
  'A favor de',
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

function joinShortLabels(text: string): string {
  const lines = text.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const bare = /^(?:municipio|estado|ejido)\b\s*(?:de)?\s*[:.\-]*\s*$/i.test(line.trim());
    const next = lines[i + 1]?.trim() ?? '';
    if (bare && next) {
      out.push(`${line.trim()} ${next}`);
      i += 1;
    } else {
      out.push(line);
    }
  }
  return out.join('\n');
}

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

function placeName(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const words = value.split(/\s+/).filter((word) => /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,16}$/.test(word));
  if (words.length < 2) return undefined;
  return words.join(' ');
}

function clean(value: string | undefined, max: number): string | undefined {
  if (!value) return undefined;
  const cut = value.split(/\b(?:municipio|estado|con una|a favor|superficie|nacido|colindan)\b/i)[0] ?? value;
  const text = cut
    .replace(/[|]+/g, ' ')
    .replace(/^[^0-9A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/, '')
    .replace(/\s+/g, ' ')
    .replace(/[.,;:]+$/, '')
    .trim();
  if (text.length < 2 || text.length > max) return undefined;
  return text;
}

function ocrDigits(value: string): string {
  return value.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
}

export function normalizeZona(value: string): string {
  let token = value.trim().split(/[\s,;]+/)[0]?.replace(/[.,;:]+$/, '') ?? '';
  token = token.replace(/\s+/g, '');
  if (/^[2zZ][-–]?\d/.test(token)) token = token.replace(/^[2zZ]/, 'Z');
  const code = token.match(/^Z-?([0-9OoIl|]{1,3})([A-Za-z])?$/i);
  if (!code) return token;
  const digits = ocrDigits(code[1]).replace(/^0+(?=\d)/, '');
  const padded = digits.length === 1 ? `0${digits}` : digits;
  const suffix = code[2] && !/^p$/i.test(code[2]) ? code[2] : '';
  return `Z-${padded}${suffix}`;
}

export function normalizePoligono(value: string): string {
  const token = value.trim().split(/\s{2,}|\t|,/)[0]?.trim().replace(/[.,;:]+$/, '') ?? '';
  const compact = ocrDigits(token.replace(/\s+/g, ''));
  const slashed = compact.match(/^(?:P)?(\d+)\/(\d+)$/i);
  if (slashed) return `P${slashed[1]}/${slashed[2]}`;
  return compact || token;
}

function extractZonePolygon(fragment: string): { zona?: string; poligono?: string } {
  const text = fragment.replace(/[‐‑‒–—]/g, '-');
  const words = text.match(/zona\s+([0-9oOilI|]{1,3})\s+pol[ií]gono\s+([0-9oOilI|]{1,3})\s*\/\s*([0-9oOilI|]{1,3})/i);
  if (words) {
    return {
      zona: normalizeZona(words[1]),
      poligono: normalizePoligono(`P${words[2]}/${words[3]}`),
    };
  }
  const compact = text.replace(/pol[ií]gono/gi, ' ').replace(/\bzona\b/gi, ' ');
  const code = compact.match(
    /([z2]\s*-\s*[0-9oOilI|]{1,3}|[z2][0-9oOilI|]{2,3})[\s.,\-–]*([p]?\s*[0-9oOilI|]{1,3}\s*\/\s*[0-9oOilI|]{1,3})/i,
  );
  if (!code) return {};
  return {
    zona: normalizeZona(code[1].replace(/\s+/g, '')),
    poligono: normalizePoligono(code[2].replace(/\s+/g, '')),
  };
}

function isColindancia(text: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 40), index);
  return /\bcon\s+(?:la\s+|el\s+|los\s+)?$/i.test(before);
}

function findParcela(text: string): { numero?: string; zona?: string; poligono?: string } {
  const re = /parcela\b\s*(?:n[^\s\d]{0,3})?\s*[:.#°*\-]*\s*(\d{1,6})([^\n]{0,48})/gi;
  let best: { numero?: string; zona?: string; poligono?: string } | null = null;
  let bestScore = -1;
  for (const match of text.matchAll(re)) {
    const index = match.index ?? 0;
    if (isColindancia(text, index)) continue;
    const zone = extractZonePolygon(match[2] ?? '');
    const around = text.slice(Math.max(0, index - 36), index);
    let score = 0;
    if (zone.zona) score += 4;
    if (/n[°º]|no\b/i.test(match[0])) score += 2;
    if (/\b(?:respecto|ampara)\b/i.test(around)) score += 3;
    if (score > bestScore) {
      bestScore = score;
      best = { numero: match[1], ...zone };
    }
  }
  return best ?? {};
}

export function parseCertificateText(raw: string): ParsedDocument {
  const text = joinShortLabels(insertBreaks(raw.replace(/\r/g, '').replace(/[‐‑‒–—]/g, '-')));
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
    /t[ií]tulo\s+de\s+propiedad\s*(?:n[°ºo.]|no\.?)?\s*[:.]?\s*([0-9][0-9A-Z/\-]{3,})/i,
    /n[°º*]\s*_?\s*([0-9]{4,}\/[0-9]{2,})/i,
    /certificado\s+parcelario\s*(?:n[°ºo.]|no\.?)?\s*[:.]?\s*([0-9A-Z][0-9A-Z/\-]{2,})/i,
    /(?:n[uú]mero\s+de\s+(?:certificado|t[ií]tulo)|(?:certificado|t[ií]tulo)\s*(?:n[uú]m(?:ero)?|no\.?|n[°º]))\s*[:.#°-]*\s*([A-Z0-9][A-Z0-9\-/]{2,})/i,
    /(?:^|\n)\s*folio(?:\s+(?:real|agrario))?\s*[:.#-]?\s*([A-Z0-9][A-Z0-9\-/]{2,})/im,
  ]);
  if (numero) {
    result.numeroDocumento = numero.replace(/[.,;:]+$/, '');
    found.push(result.docType === 'titulo' ? 'número de título' : 'número de certificado');
  }

  const clause = findParcela(text);
  const parcela =
    clause.numero ||
    firstMatch(text, [/(?:^|\n)\s*(?:n[uú]mero\s+de\s+)?parcela\b\s*(?:n[uú]m(?:ero)?|no\.?|n[°º])?\s*[:.#°-]*\s*(\d{1,6}[A-Za-z]?)/i]);
  if (parcela) {
    result.numeroParcela = parcela;
    found.push('número de parcela');
  }

  const zona = clean(firstMatch(text, [/(?:^|\n)\s*zona\b\s*[:.#-]?\s*([^\n]+)/i]), 24);
  if (zona) {
    result.zona = normalizeZona(zona);
    found.push('zona');
  } else if (clause.zona) {
    result.zona = clause.zona;
    found.push('zona');
  }

  const poligono = clean(firstMatch(text, [/(?:^|\n)\s*pol[ií]gono\b\s*[:.#-]?\s*([^\n]+)/i]), 24);
  if (poligono) {
    result.poligono = normalizePoligono(poligono);
    found.push('polígono');
  } else if (clause.poligono) {
    result.poligono = clause.poligono;
    found.push('polígono');
  }

  const titular = clean(
    firstMatch(text, [
      /a\s+favor\s+de\s+[_*\-\s]*([A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑa-záéíóúüñ .'’-]{3,})/i,
      /(?:^|\n)\s*(?:nombre\s+del\s+titular|titular|propietario|poseedor)\b\s*[:.#-]?\s*([^\n]+)/i,
      /(?:^|\n)\s*nombre\b\s*[:.-]\s*([^\n]+)/i,
    ]),
    90,
  );
  if (titular) {
    result.titular = titular;
    found.push('nombre del titular');
  }

  const superficie = readSuperficie(text);
  if (superficie) {
    result.superficie = superficie;
    found.push('superficie');
  }

  const ejido = clean(
    firstMatch(text, [/(?:^|\n|,)\s*(?:del?\s+)?(?:ejido|n[uú]cleo\s+agrario|comunidad)\b\s*[:.#-]?\s*([^\n,]+)/i]),
    80,
  );
  const home = text.match(/domicilio\s+en\s+[^,\n]*,\s*([A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑ\s]{4,}?)\s*,/i);
  const fromHome = home?.[1]?.replace(/\s+/g, ' ').trim();
  const fromLabel = ejido?.replace(/^(?:del?\s+)/i, '');
  const chosenEjido = placeName(fromLabel) || placeName(fromHome);
  if (chosenEjido) {
    result.ejido = chosenEjido;
    found.push('ejido');
  }

  const municipio = clean(firstMatch(text, [/(?:^|\n)\s*municipio\b\s*(?:de\s+)?[:.#-]?\s*([^\n,]+)/i]), 60);
  if (municipio) {
    result.municipio = municipio.replace(/^(?:de|del)\s+/i, '');
    found.push('municipio');
  }

  const estado = clean(firstMatch(text, [/(?:^|\n)\s*estado\b\s*(?:de\s+)?[:.#-]?\s*([^\n,]+)/i]), 40);
  if (estado) {
    result.estado = estado.replace(/^(?:de|del)\s+/i, '');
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

function readSuperficie(text: string): string | undefined {
  const patterns = [
    /con\s+una\s+superficie\s+de\s+(\d+\s*-\s*\d+\s*-\s*\d+(?:[.,]\d+)?)/gi,
    /superficie\b\s*(?:de\s+)?[:.#-]?\s*(\d+\s*-\s*\d+\s*-\s*\d+(?:[.,]\d+)?)/gi,
    /superficie\b\s*(?:de\s+)?[:.#-]?\s*(\d+\s*(?:ha|has|hectáreas?|hectareas?)\s+\d+\s*(?:a|as|áreas?|areas?)\s+\d+(?:[.,]\d+)?)/gi,
  ];
  let chosen: { canonical: string; squareMeters: number } | null = null;
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const parsed = parseSuperficie(match[1] ?? '');
      if (!parsed || parsed.squareMeters <= 0) continue;
      if (!chosen || parsed.squareMeters > chosen.squareMeters) chosen = parsed;
    }
    if (chosen && pattern.source.startsWith('con')) break;
  }
  return chosen?.canonical;
}

export function mergeParsed(parts: ParsedDocument[]): ParsedDocument {
  const merged: ParsedDocument = { vertices: [], found: [], missing: [] };
  for (const part of parts) {
    if (!merged.docType && part.docType) merged.docType = part.docType;
    if (!merged.numeroDocumento && part.numeroDocumento) merged.numeroDocumento = part.numeroDocumento;
    if (!merged.numeroParcela && part.numeroParcela) merged.numeroParcela = part.numeroParcela;
    if (!merged.zona && part.zona) merged.zona = part.zona;
    if (!merged.poligono && part.poligono) merged.poligono = part.poligono;
    if (!merged.titular && part.titular) merged.titular = part.titular;
    if (!merged.superficie && part.superficie) merged.superficie = part.superficie;
    if (!merged.ejido && part.ejido) merged.ejido = part.ejido;
    if (!merged.municipio && part.municipio) merged.municipio = part.municipio;
    if (!merged.estado && part.estado) merged.estado = part.estado;
    for (const vertex of part.vertices) {
      const previous = merged.vertices[merged.vertices.length - 1];
      if (previous && previous.x === vertex.x && previous.y === vertex.y) continue;
      merged.vertices.push(vertex);
    }
  }
  if (merged.docType) merged.found.push('tipo de documento');
  if (merged.numeroDocumento) merged.found.push(merged.docType === 'titulo' ? 'número de título' : 'número de certificado');
  if (merged.numeroParcela) merged.found.push('número de parcela');
  if (merged.zona) merged.found.push('zona');
  if (merged.poligono) merged.found.push('polígono');
  if (merged.titular) merged.found.push('nombre del titular');
  if (merged.superficie) merged.found.push('superficie');
  if (merged.ejido) merged.found.push('ejido');
  if (merged.municipio) merged.found.push('municipio');
  if (merged.estado) merged.found.push('estado');
  if (merged.vertices.length) merged.found.push(`${merged.vertices.length} vértices`);
  const checks: [boolean, string][] = [
    [Boolean(merged.numeroDocumento), merged.docType === 'titulo' ? 'número de título' : 'número de certificado'],
    [Boolean(merged.numeroParcela), 'número de parcela'],
    [Boolean(merged.zona), 'zona'],
    [Boolean(merged.poligono), 'polígono'],
    [Boolean(merged.titular), 'nombre del titular'],
    [Boolean(merged.superficie), 'superficie'],
    [Boolean(merged.ejido), 'ejido'],
    [Boolean(merged.municipio), 'municipio'],
    [Boolean(merged.estado), 'estado'],
    [merged.vertices.length >= 3, 'tabla de vértices'],
  ];
  merged.missing = checks.filter(([ok]) => !ok).map(([, name]) => name);
  return merged;
}

export function parseSummary(parsed: ParsedDocument): string {
  const got = parsed.found.length ? parsed.found.join(', ') : 'muy poco';
  if (!parsed.missing.length) {
    return `Encontré: ${got}. Revisa y corrige antes de generar el KMZ: el reconocimiento puede equivocarse.`;
  }
  return `Llené lo que pude leer (${got}). Falta: ${parsed.missing.join(', ')}. Escríbelo en el formulario; un campo vacío no impide generar el KMZ.`;
}
