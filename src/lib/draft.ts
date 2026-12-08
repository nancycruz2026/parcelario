import { DEFAULT_BORDER, DEFAULT_FILL } from './colors';
import { newId } from './ids';
import type { ParsedDocument } from '../types';
import type { Draft, Vertex } from '../types';

const STORAGE_KEY = 'parcelario-borrador';

export function blankVertex(): Vertex {
  return { id: newId(), label: '', x: '', y: '' };
}

export function emptyDraft(): Draft {
  const now = Date.now();
  return {
    id: newId(),
    docType: 'certificado',
    numeroDocumento: '',
    numeroParcela: '',
    zona: '',
    poligono: '',
    titular: '',
    superficie: '',
    ejido: '',
    municipio: '',
    estado: '',
    vertices: [blankVertex(), blankVertex(), blankVertex(), blankVertex()],
    crsMode: 'utm',
    utmZone: 14,
    centralMeridian: '-99',
    falseEasting: '500000',
    falseNorthing: '0',
    scaleFactor: '0.9996',
    fillHex: DEFAULT_FILL,
    borderHex: DEFAULT_BORDER,
    createdAt: now,
    updatedAt: now,
  };
}

export function loadDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Draft;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.vertices)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveDraft(draft: Draft): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Private mode can refuse storage. The form still works for this visit.
  }
}

export function applyParsed(draft: Draft, parsed: ParsedDocument): Draft {
  const next: Draft = { ...draft, updatedAt: Date.now() };
  if (parsed.docType) next.docType = parsed.docType;
  if (parsed.numeroDocumento) next.numeroDocumento = parsed.numeroDocumento;
  if (parsed.numeroParcela) next.numeroParcela = parsed.numeroParcela;
  if (parsed.zona) next.zona = parsed.zona;
  if (parsed.poligono) next.poligono = parsed.poligono;
  if (parsed.titular) next.titular = parsed.titular;
  if (parsed.superficie) next.superficie = parsed.superficie;
  if (parsed.ejido) next.ejido = parsed.ejido;
  if (parsed.municipio) next.municipio = parsed.municipio;
  if (parsed.estado) next.estado = parsed.estado;
  const blankTable = draft.vertices.every((vertex) => !vertex.x.trim() && !vertex.y.trim());
  if (parsed.vertices.length >= 3 || (blankTable && parsed.vertices.length > 0)) {
    next.vertices = parsed.vertices.map((vertex) => ({ id: newId(), ...vertex }));
  }
  return next;
}
