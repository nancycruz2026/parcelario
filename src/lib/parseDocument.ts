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

function clean(value: string | undefined, max: number): string | undefined {
  if (!value) return undefined;
  const cut = value.split(/\b(?:municipio|estado|con una|a favor|superficie|nacido|colindan)\b/i)[0] ?? value;
  const text = cut
    .replace(/[|]+/g, ' ')
    .replace(/^[^0-9A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s.,;:_—–-]+$/g, '')
    .replace(/([A-ZÁÉÍÓÚÜÑ]{4,}?)(JAVIER|JOSE|MARIA|GUADALUPE|HERNANDEZ|LOPEZ|GARCIA)\b/g, '$1 $2')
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
  // A scanned Z is often read as 2 or 7: "7-07" next to a polygon is Z-07.
  if (/^[27zZ][-–]?\d/.test(token)) token = token.replace(/^[27zZ]/, 'Z');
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
  // "Z 2 P 2/2" often comes out as "22 P 2/2": the Z read as a 2, the zone number right behind it.
  const glued = compact.match(/(?:^|[\s,.;])([z27])\s*(\d{1,2})\s+(p\s*\d{1,3}\s*\/\s*\d{1,3})/i);
  if (glued && !/[z27]\s*-/i.test(compact.slice(0, glued.index ?? 0))) {
    return { zona: normalizeZona(`Z${glued[2]}`), poligono: normalizePoligono(glued[3].replace(/\s+/g, '')) };
  }
  const code = compact.match(
    /([z27]\s*-\s*[0-9oOilI|]{1,3}|[z27][0-9oOilI|]{2,3})[\s.,\-–]*([p]?\s*[0-9oOilI|]{1,3}\s*\/\s*[0-9oOilI|]{1,3})/i,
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

function countNumber(text: string, numero: string): number {
  return [...text.matchAll(new RegExp(`(?<![\\d])${numero}(?![\\d])`, 'g'))].length;
}

function oneDigitApart(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diffs = 0;
  for (let i = 0; i < left.length; i += 1) if (left[i] !== right[i]) diffs += 1;
  return diffs === 1;
}

function findParcela(text: string): { numero?: string; zona?: string; poligono?: string } {
  // A scanned underline or stamp often sits between "N°" and the number: "PARCELA N* __ 235".
  const re = /parcela\b\s*(?:n[^\s\d]{0,3})?[\s:.#°*_\-]*(\d{1,6})([^\n]{0,48})/gi;
  const found: Array<{ numero: string; zona?: string; poligono?: string; score: number }> = [];
  for (const match of text.matchAll(re)) {
    const index = match.index ?? 0;
    if (isColindancia(text, index)) continue;
    const zone = extractZonePolygon(match[2] ?? '');
    const around = text.slice(Math.max(0, index - 36), index);
    let score = 0;
    if (zone.zona) score += 4;
    if (/n[°º]|no\b/i.test(match[0])) score += 2;
    if (/\b(?:respecto|ampara)\b/i.test(around)) score += 3;
    found.push({ numero: match[1], ...zone, score });
  }
  for (const match of text.matchAll(/sja\s*p?\s*(\d{2,4})\b/gi)) {
    found.push({ numero: match[1], score: 1 });
  }
  const besideZone = text.match(/(\d{2,4})\s+([zZ27]\s*-\s*[0-9]{2})\s+((?:[pP])?\s*[0-9]{1,2}\s*\/\s*[0-9]{1,2})/);
  if (besideZone?.[1]) {
    return {
      numero: besideZone[1],
      zona: normalizeZona(besideZone[2] ?? ''),
      poligono: normalizePoligono(besideZone[3] ?? ''),
    };
  }
  if (!found.length) return {};
  const zoned = found.reduce((best, item) => (item.score > best.score ? item : best), found[0]);
  const scoreOf = (numero: string) =>
    Math.max(...found.filter((item) => item.numero === numero).map((item) => item.score));
  const allNumbers = [...new Set(found.map((item) => item.numero))];
  // "RESPECTO DE LA PARCELA N° 235" outranks a number that merely repeats in the boundaries and the plan.
  // A header one digit away ("SJAP 235" against a line read as 236) stays in the vote; the tie-break below picks it.
  const top = Math.max(...allNumbers.map(scoreOf));
  const numbers =
    top >= 5
      ? allNumbers.filter((numero) => {
          if (scoreOf(numero) === top) return true;
          const inTitle = new RegExp(`sja\\s*p?\\s*${numero}\\b`, 'i').test(text);
          return inTitle && allNumbers.some((other) => scoreOf(other) === top && oneDigitApart(numero, other));
        })
      : allNumbers;
  let chosen = numbers[0];
  let bestCount = -1;
  for (const numero of numbers) {
    const count = countNumber(text, numero);
    const titled = new RegExp(`sja\\s*p?\\s*${numero}\\b`, 'i').test(text);
    const currentTitled = new RegExp(`sja\\s*p?\\s*${chosen}\\b`, 'i').test(text);
    const betterCount = count > bestCount;
    const tieBrokenByTitle = count === bestCount && titled && !currentTitled && oneDigitApart(numero, chosen);
    const tieBrokenByScore = count === bestCount && !titled && !currentTitled && scoreOf(numero) > scoreOf(chosen);
    if (betterCount || tieBrokenByTitle || tieBrokenByScore) {
      chosen = numero;
      bestCount = count;
    }
  }
  return { numero: chosen, zona: zoned.zona, poligono: zoned.poligono };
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
    /t[ií]tulo\s+de\s+propiedad[\s\S]{0,80}?(?:n\s*[°ººo*.]|no\.?)?\s*[:.]?\s*([0-9][0-9\s/]{5,})/i,
    /certificado\s+parcelario[\s\S]{0,80}?(?:n\s*[°ººo*.]|no\.?)?\s*[:.]?\s*([0-9][0-9\s/]{5,})/i,
    /(?:n[uú]mero\s+de\s+(?:certificado|t[ií]tulo))\s*[:.#°-]*\s*([A-Z0-9\-/]*\d[A-Z0-9\-/]*)/i,
    /(?:^|\n)[^\n]{0,16}(0{4,}\d{4,})(?!\d)/i,
    /n[°º*]\s*_?\s*([0-9]{4,}\/[0-9]{2,})/i,
  ]);
  if (numero && /\d{4,}/.test(numero)) {
    result.numeroDocumento = numero.replace(/\s+/g, '').replace(/[.,;:]+$/, '');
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

  const looseZone = text.match(
    /([zZ27]\s*-\s*[0-9OoIl|]{2}|[zZ]\s*[0-9OoIl|]{2})\s*[,.\s-]*((?:p|P)?\s*[0-9OoIl|]{1,2}\s*\/\s*[0-9OoIl|]{1,2})/,
  );
  const zona = clean(firstMatch(text, [/(?:^|\n)\s*zona\b\s*[:.#-]?\s*([^\n]+)/i]), 24);
  if (zona) {
    result.zona = normalizeZona(zona);
    found.push('zona');
  } else if (clause.zona || looseZone?.[1]) {
    result.zona = clause.zona || normalizeZona(looseZone?.[1] ?? '');
    found.push('zona');
  }

  const poligono = clean(firstMatch(text, [/(?:^|\n)\s*pol[ií]gono\b\s*[:.#-]?\s*([^\n]+)/i]), 24);
  if (poligono) {
    result.poligono = normalizePoligono(poligono);
    found.push('polígono');
  } else if (clause.poligono || looseZone?.[2]) {
    result.poligono = clause.poligono || normalizePoligono(looseZone?.[2] ?? '');
    found.push('polígono');
  }

  const titular = clean(
    firstMatch(text, [
      /a\s+favor\s*de\s+[_*\-\s]*([A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑa-záéíóúüñ .'’-]{3,})/i,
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

  const ejidoRaw = firstMatch(text, [
    /ejido\b\s*[:.#-]?\s*([A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑa-záéíóúüñ\s]{2,40}?)(?=\s*(?:,|$|\n|municipio|estado))/i,
    /(?:^|\n|,)\s*(?:del?\s+)?(?:ejido|n[uú]cleo\s+agrario|comunidad)\b\s*[:.#-]?\s*([^\n,]+)/i,
  ]);
  const home = text.match(/domicilio\s+en\s+[^,\n]*,\s*([A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑa-záéíóúüñ\s]{3,}?)\s*,/i);
  const birth = text.match(/\b([A-ZÁÉÍÓÚÜÑ]{6,})\s*,\s*[A-ZÁÉÍÓÚÜÑ]+\s*,\s*qu?er[eé]taro\b/i);
  const chosenEjido = ejidoName(ejidoRaw) || ejidoName(home?.[1]) || ejidoName(birth?.[1]);
  if (chosenEjido) {
    result.ejido = chosenEjido;
    found.push('ejido');
  }

  const municipio = readMunicipio(text);
  if (municipio) {
    result.municipio = municipio;
    found.push('municipio');
  }

  const estado = readEstado(text);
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

function ejidoName(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const words = value
    .replace(/[_|—–-]+/g, ' ')
    .split(/\s+/)
    .map((word) => word.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, ''))
    .filter((word) => word.length >= 3 || /^(?:el|san)$/i.test(word));
  while (words[0] && /^(?:ejido|del|de|la|los|las)$/i.test(words[0])) words.shift();
  if (words.length >= 2) return words.slice(0, 5).join(' ');
  if (words[0] && words[0].length >= 6) return words[0];
  return undefined;
}

function readablePlace(value: string): boolean {
  const plain = value.normalize('NFD').replace(/\p{M}/gu, '');
  if (!/^[A-Za-z]{4,}$/.test(plain) || /[a-z][A-Z]/.test(plain)) return false;
  // "Soon" is a misread of an all-caps place. A real title-case name is longer.
  if (plain !== plain.toUpperCase() && plain.length < 6) return false;
  return true;
}

function neighborLine(lines: string[], index: number, step: number): string | undefined {
  for (let i = index + step; i >= 0 && i < lines.length; i += step) {
    if ((lines[i] ?? '').trim()) return lines[i];
    if (Math.abs(i - index) > 3) return undefined;
  }
  return undefined;
}

function placeToken(line: string): string | undefined {
  const match = line.trim().match(/^[^A-Za-zÁÉÍÓÚÜÑ]*([A-ZÁÉÍÓÚÜÑ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{3,})/);
  const token = match?.[1];
  if (!token || !readablePlace(token) || /^(?:estado|superficie|ejido|parcela|titulo|certificado)$/i.test(token)) return undefined;
  return accentPlace(token);
}

function readMunicipio(text: string): string | undefined {
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (!/municipio\s*(?:de\b|:)/i.test(line)) continue;
    const same = line.match(
      /municipio\s*(?:de\b|:)?\s*[^A-Za-zÁÉÍÓÚÜÑ\n]{0,16}((?:el|la|los|las)\s+)([A-ZÁÉÍÓÚÜÑ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{3,})|municipio\s*(?:de\b|:)?\s*[^A-Za-zÁÉÍÓÚÜÑ\n]{0,16}([A-ZÁÉÍÓÚÜÑ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{3,})/i,
    );
    const name = same?.[2] ?? same?.[3];
    if (name && readablePlace(name) && !/^(?:estado|ejido|superficie|parcela)$/i.test(name)) {
      const place = placeWords([(same?.[1] ?? '').trim(), name].filter(Boolean).join(' '));
      if (place) return accentPlace(place);
    }
    const previous = placeWords(placeToken(neighborLine(lines, i, -1) ?? ''));
    if (previous) return accentPlace(previous);
    const next = placeWords(placeToken(neighborLine(lines, i, 1) ?? ''));
    if (next) return accentPlace(next);
  }
  const colon = text.match(/\b(col[oó]n)\b/i);
  if (colon?.[1]) return accentPlace(colon[1].toUpperCase());
  const cleanState = text.match(/\b(QUER[EÉ]TARO)\b/);
  if (cleanState && /municipio/i.test(text)) return 'QUERÉTARO';
  return undefined;
}

function readEstado(text: string): string | undefined {
  const match = text.match(/estado\s+de\s+([^\n]+)/i);
  if (!match) {
    const bare = text.match(/\b(qu?er[eé]taro)\b/i);
    return bare?.[1] ? accentPlace(bare[1]) : undefined;
  }
  const cut = (match[1] ?? '').replace(/\bconuna\b/gi, ' ').split(/,|\bcon\s*una\b/i)[0] ?? '';
  const place = sanePlace(cut);
  if (!place || /\b(?:unidos|civil|casado|solter|profesionista|ocupaci)/i.test(place)) {
    const bare = text.match(/\b(qu?er[eé]taro)\b/i);
    return bare?.[1] ? accentPlace(bare[1]) : undefined;
  }
  return accentPlace(place.split(/\s+/)[0] ?? place);
}

function accentWord(word: string): string {
  const plain = word.normalize('NFD').replace(/\p{M}/gu, '');
  const upper = plain === plain.toUpperCase();
  if (/^queretaro$/i.test(plain)) return upper ? 'QUERÉTARO' : 'Querétaro';
  if (/^colon$/i.test(plain)) return upper ? 'COLÓN' : 'Colón';
  if (/^marques$/i.test(plain)) return upper ? 'MARQUÉS' : 'Marqués';
  return word;
}

function accentPlace(value: string): string {
  return value.split(/\s+/).map(accentWord).join(' ');
}

const NOT_A_PLACE = /^(?:inscripcion|inmobiliario|anotacion|gobierno|preferencia|humanos|desarrollo|asentamientos|consecuencia|certificado|titulo|folio|registro|nacional|delegado|area|terreno)$/i;

function placeWords(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const head = value.split(/\s+/)[0] ?? '';
  const plain = head.normalize('NFD').replace(/\p{M}/gu, '');
  if (NOT_A_PLACE.test(plain)) return undefined;
  return value;
}

function sanePlace(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const words = value
    .replace(/[_|]+/g, ' ')
    .replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 3 && /^[A-ZÁÉÍÓÚÜÑ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ]*$/.test(word) && !/[a-záéíóúüñ][A-ZÁÉÍÓÚÜÑ]/.test(word));
  if (words.length === 1 && words[0].length < 4) return undefined;
  if (words.some((word) => word.length >= 4)) return words.slice(0, 4).join(' ');
  const folded = value.normalize('NFD').replace(/\p{M}/gu, '');
  if (/queretar|eretar/i.test(folded)) return 'Querétaro';
  return undefined;
}

/** OCR often writes the hectare hyphen as a dot: 3.90-52.291. */
function canonicalizeSuperficie(raw: string): string | undefined {
  let token = raw.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/\s+/g, '').replace(/[‐‑‒–—]/g, '-');
  const dotted = token.match(/^(\d{1,4})[.](\d{2})[-.](\d{2}(?:[.,]\d+)?)/);
  if (dotted) token = `${dotted[1]}-${dotted[2]}-${dotted[3].replace(',', '.')}`;
  const glued = token.match(/^(\d{1,3})-(\d{2})(\d{2,}(?:\.\d+)?)$/);
  if (glued) token = `${glued[1]}-${glued[2]}-${glued[3]}`;
  const parsed = parseSuperficie(token);
  if (!parsed || parsed.squareMeters <= 0 || parsed.areas > 99) return undefined;
  return parsed.canonical;
}

const WORD_NUMBER: Record<string, number> = {
  cero: 0, uno: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17,
  dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24,
  veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30,
  cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100,
  doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600,
  setecientos: 700, ochocientos: 800, novecientos: 900,
};

function wordsToNumber(phrase: string): number | undefined {
  const parts = phrase
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/-/g, ' ')
    .split(/\s+/)
    .filter((word) => word && word !== 'y');
  if (!parts.length) return undefined;
  let total = 0;
  for (const part of parts) {
    if (!(part in WORD_NUMBER)) return undefined;
    total += WORD_NUMBER[part];
  }
  return total;
}

function numberKey(word: string): string {
  const key = word
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/centi?areas?$/, '');
  if (key === 'y') return 'y';
  if (key in WORD_NUMBER) return key;
  // The scan writes noventa as hoyenta: n→h and v→y.
  const repaired = key.replace(/y/g, 'v').replace(/^h/, 'n');
  return repaired in WORD_NUMBER ? repaired : '';
}

/** The amount is the number words sitting against the unit, not the paragraph before them. */
function trailingNumber(phrase: string): number | undefined {
  const keys = phrase.split(/\s+/).map(numberKey);
  const tail: string[] = [];
  for (let i = keys.length - 1; i >= 0; i -= 1) {
    if (keys[i] === 'y') continue;
    if (!keys[i]) break;
    tail.unshift(keys[i]);
  }
  return tail.length ? wordsToNumber(tail.join(' ')) : undefined;
}

function readSpokenSuperficie(text: string): string | undefined {
  const flat = text.replace(/-/g, ' ');
  const match = flat.match(
    /([a-záéíóúüñ\s]+?)\s+hectareas?\s*[,;.]?\s+([a-záéíóúüñ\s]+?)\s+areas?\s*[,;.]?\s+([a-záéíóúüñ\s]+?)\s+punto\s+([a-záéíóúüñ\s]+)/i,
  );
  if (!match) return undefined;
  const hectares = trailingNumber(match[1] ?? '');
  const areas = trailingNumber(match[2] ?? '');
  const whole = trailingNumber(match[3] ?? '');
  const fractionWords: string[] = [];
  for (const word of (match[4] ?? '').split(/\s+/)) {
    const key = numberKey(word);
    if (!word.trim()) continue;
    if (key) fractionWords.push(key);
    else break;
  }
  const fraction = wordsToNumber(fractionWords.join(' '));
  if (hectares == null || areas == null || whole == null || fraction == null || areas > 99) return undefined;
  return canonicalizeSuperficie(`${hectares}-${areas}-${whole}.${String(fraction).padStart(3, '0')}`);
}

function readSuperficie(text: string): string | undefined {
  const patterns = [
    /con\s*una\s*superficie\s*de\s*([0-9oOilI][0-9oOilI.,\-]{3,24})/gi,
    /superficie\b\s*(?:de\s*)?[:.#-]?\s*([0-9][0-9.,\-]{3,24})/gi,
    /superficie\b\s*(?:de\s+)?[:.#-]?\s*(\d+\s*(?:ha|has|hectáreas?|hectareas?)\s+\d+\s*(?:a|as|áreas?|areas?)\s+\d+(?:[.,]\d+)?)/gi,
  ];
  for (const pattern of patterns) {
    let chosen: string | undefined;
    for (const match of text.matchAll(pattern)) {
      const canonical = canonicalizeSuperficie(match[1] ?? '');
      if (!canonical) continue;
      chosen = canonical;
      if (pattern.source.startsWith('con')) return chosen;
    }
    if (chosen) return chosen;
  }
  return readSpokenSuperficie(text);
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
