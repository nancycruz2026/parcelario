import type { Draft, Project, ProjectParcel } from '../types';
import { assessDraft } from './assess';
import { newId } from './ids';
import { interiorPoint } from './polygon';
import { parseSuperficie } from './superficie';

export const GROUP_PALETTE = ['#3D8BFF', '#F07A28', '#2FBF71', '#8B6BCF', '#F5C518', '#E85D4C', '#1B3A2F', '#FF80C0'];

export function emptyProject(name: string): Project {
  const now = Date.now();
  return {
    id: newId(),
    name: name.trim(),
    groupBy: 'none',
    useGroupColors: false,
    groupColors: {},
    showOutline: false,
    parcels: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function groupKey(project: Pick<Project, 'groupBy'>, parcel: Pick<ProjectParcel, 'ejido' | 'grupo'>): string {
  if (project.groupBy === 'ejido') return parcel.ejido.trim() || 'Sin ejido';
  if (project.groupBy === 'grupo') return parcel.grupo.trim() || 'Sin grupo';
  return '';
}

export function effectiveFill(project: Project, parcel: ProjectParcel): string {
  if (!project.useGroupColors || project.groupBy === 'none') return parcel.fillHex;
  return project.groupColors[groupKey(project, parcel)] || parcel.fillHex;
}

export function syncGroupColors(project: Project): Project {
  if (project.groupBy === 'none') return project;
  const keys = [...new Set(project.parcels.map((parcel) => groupKey(project, parcel)))];
  const groupColors = { ...project.groupColors };
  let changed = false;
  keys.forEach((key, index) => {
    if (!groupColors[key]) {
      groupColors[key] = GROUP_PALETTE[index % GROUP_PALETTE.length];
      changed = true;
    }
  });
  return changed ? { ...project, groupColors } : project;
}

export function projectTotals(parcels: ProjectParcel[]): { declaredM2: number; computedM2: number; declaredCount: number; computedCount: number } {
  return parcels.reduce(
    (totals, parcel) => {
      if (parcel.declaredM2 != null) {
        totals.declaredM2 += parcel.declaredM2;
        totals.declaredCount += 1;
      }
      if (parcel.computedM2 != null) {
        totals.computedM2 += parcel.computedM2;
        totals.computedCount += 1;
      }
      return totals;
    },
    { declaredM2: 0, computedM2: 0, declaredCount: 0, computedCount: 0 },
  );
}

export function parcelFromDraft(draft: Draft): ProjectParcel | null {
  const assessment = assessDraft(draft);
  if (assessment.vertices.length < 3 || !assessment.interior || assessment.errors.length) return null;
  const declared = draft.superficie.trim() ? parseSuperficie(draft.superficie) : null;
  return {
    id: newId(),
    historyId: draft.id,
    numeroParcela: draft.numeroParcela.trim(),
    docType: draft.docType,
    numeroDocumento: draft.numeroDocumento.trim(),
    zona: draft.zona.trim(),
    poligono: draft.poligono.trim(),
    titular: draft.titular.trim(),
    superficie: declared?.canonical || draft.superficie.trim(),
    declaredM2: declared?.squareMeters ?? assessment.declared?.squareMeters ?? null,
    computedM2: assessment.computedM2,
    ejido: draft.ejido.trim(),
    municipio: draft.municipio.trim(),
    estado: draft.estado.trim(),
    fillHex: draft.fillHex,
    grupo: draft.titular.trim(),
    ring: assessment.vertices.map((vertex) => ({ lon: vertex.lon, lat: vertex.lat })),
    label: { lon: assessment.interior.lon, lat: assessment.interior.lat },
  };
}

export function labelForRing(ring: { lon: number; lat: number }[]): { lon: number; lat: number } {
  const inside = interiorPoint(ring.map((point) => ({ x: point.lon, y: point.lat })));
  if (!inside) return ring[0] ?? { lon: 0, lat: 0 };
  return { lon: inside.x, lat: inside.y };
}
