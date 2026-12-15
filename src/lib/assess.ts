import type { Draft } from '../types';
import { parseCoord } from './numbers';
import {
  duplicateVertices,
  edgesCross,
  interiorPoint,
  ringArea,
  stripClosing,
  type XY,
} from './polygon';
import { parseMeridian, parseScale, projectToLatLon, type ProjectedCrs } from './projection';
import { formatHaFromM2, parseSuperficie, type Superficie } from './superficie';

export type AssessedVertex = XY & { label: string; lat: number; lon: number };

export type Assessment = {
  vertices: AssessedVertex[];
  errors: string[];
  warnings: string[];
  declared: Superficie | null;
  computedM2: number | null;
  computedHaText: string | null;
  diffM2: number | null;
  diffPct: number | null;
  interior: { x: number; y: number; lat: number; lon: number } | null;
  crossing: boolean;
  closed: boolean;
};

export function formatDiffPercent(diffPct: number): string {
  const abs = Math.abs(diffPct);
  return abs >= 10 ? String(Math.round(abs)) : abs.toFixed(1);
}

function crsFromDraft(draft: Draft, errors: string[]): ProjectedCrs | null {
  if (draft.crsMode === 'utm') return { mode: 'utm', zone: draft.utmZone };
  const lon0 = parseMeridian(draft.centralMeridian);
  const k = parseScale(draft.scaleFactor);
  const x0 = parseCoord(draft.falseEasting);
  const y0 = parseCoord(draft.falseNorthing);
  if (lon0 == null) errors.push('Escribe el meridiano central en grados. El oeste es negativo, por ejemplo −99 o 99° O.');
  if (k == null) errors.push('El factor de escala tiene que ser mayor que cero, por ejemplo 0.9996.');
  if (x0 == null || y0 == null) errors.push('Revisa el falso este y el falso norte.');
  if (lon0 == null || k == null || x0 == null || y0 == null) return null;
  return { mode: 'tme', lon0, k, x0, y0 };
}

export function assessDraft(draft: Draft): Assessment {
  const errors: string[] = [];
  const warnings: string[] = [];
  const declared = draft.superficie.trim() ? parseSuperficie(draft.superficie) : null;
  if (draft.superficie.trim() && !declared) {
    warnings.push('No entendí la superficie. Usa el formato 10-20-32.230 (hectáreas-áreas-centiáreas).');
  }

  const crs = crsFromDraft(draft, errors);
  const raw: { label: string; x: number; y: number }[] = [];
  draft.vertices.forEach((vertex, index) => {
    if (!vertex.x.trim() || !vertex.y.trim()) return;
    const x = parseCoord(vertex.x);
    const y = parseCoord(vertex.y);
    const label = vertex.label.trim() || String(index + 1);
    if (x == null || y == null) {
      errors.push(`El vértice ${label} no tiene coordenadas válidas.`);
      return;
    }
    raw.push({ label, x, y });
  });

  if (raw.length < 3) errors.push('Hacen falta al menos tres vértices.');
  const { points, closed } = stripClosing(raw);
  if (closed) {
    warnings.push('El primer y el último vértice son el mismo: así cierra el polígono. Lo cuento una sola vez.');
  }
  const duplicates = duplicateVertices(points);
  if (duplicates.length) {
    const list = duplicates
      .slice(0, 3)
      .map(([a, b]) => `${a} y ${b}`)
      .join(', ');
    warnings.push(`Hay vértices repetidos (${list}).`);
  }
  const crossing = points.length >= 4 && edgesCross(points);
  if (crossing) warnings.push('Hay lados que se cruzan. Revisa el orden de los vértices.');

  // Un vértice mal leído suele caer a kilómetros del resto y deforma todo el polígono.
  if (points.length >= 3) {
    const middle = (values: number[]): number => {
      const sorted = [...values].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    };
    const cx = middle(points.map((point) => point.x));
    const cy = middle(points.map((point) => point.y));
    const far = points.filter((point) => Math.hypot(point.x - cx, point.y - cy) > 10_000);
    if (far.length) {
      const names = far
        .slice(0, 3)
        .map((point) => point.label)
        .join(', ');
      warnings.push(
        `${far.length === 1 ? 'El vértice' : 'Los vértices'} ${names} ${far.length === 1 ? 'queda' : 'quedan'} a más de 10 km de los demás. Casi seguro está mal leído: revisa sus coordenadas.`,
      );
    }
  }

  const computedM2 = points.length >= 3 ? ringArea(points) : null;
  const computedHaText = computedM2 == null ? null : formatHaFromM2(computedM2);
  let diffM2: number | null = null;
  let diffPct: number | null = null;
  if (declared && computedM2 != null) {
    diffM2 = computedM2 - declared.squareMeters;
    diffPct = declared.squareMeters > 0 ? (diffM2 / declared.squareMeters) * 100 : null;
    if (diffPct != null && Math.abs(diffPct) > 1) {
      warnings.push(
        `La superficie de los vértices y la del documento difieren ${formatDiffPercent(diffPct)} %. Revisa el cuadro de construcción.`,
      );
    }
  }

  const vertices: AssessedVertex[] = [];
  if (crs) {
    for (const point of points) {
      try {
        const ll = projectToLatLon(point.x, point.y, crs);
        vertices.push({ ...point, ...ll });
      } catch {
        errors.push(`No pude convertir el vértice ${point.label}.`);
      }
    }
  }

  let interior: Assessment['interior'] = null;
  if (crs && points.length >= 3 && vertices.length === points.length) {
    const inside = interiorPoint(points);
    if (inside) {
      try {
        const ll = projectToLatLon(inside.x, inside.y, crs);
        interior = { ...inside, ...ll };
      } catch {
        interior = null;
      }
    }
  }

  return {
    vertices,
    errors,
    warnings,
    declared,
    computedM2,
    computedHaText,
    diffM2,
    diffPct,
    interior,
    crossing,
    closed,
  };
}
