import { area } from '@turf/area';
import { featureCollection, polygon } from '@turf/helpers';
import { union } from '@turf/union';

export type LonLat = { lon: number; lat: number };

export type OutlinePart = {
  outer: LonLat[];
  holes: LonLat[][];
};

export type ProjectOutline = {
  parts: OutlinePart[];
  squareMeters: number;
};

function openRing(points: LonLat[]): LonLat[] {
  if (points.length < 2) return points;
  const first = points[0];
  const last = points[points.length - 1];
  if (Math.abs(first.lon - last.lon) < 1e-12 && Math.abs(first.lat - last.lat) < 1e-12) return points.slice(0, -1);
  return points;
}

function closePositions(ring: LonLat[]): [number, number][] {
  const open = openRing(ring);
  if (open.length < 3) return [];
  const positions = open.map((point) => [point.lon, point.lat] as [number, number]);
  positions.push(positions[0]);
  return positions;
}

function fromPositions(ring: number[][]): LonLat[] {
  return openRing(ring.map(([lon, lat]) => ({ lon, lat })));
}

/** Dissolved outer boundary of every parcel. Disjoint parcels stay as separate parts. */
export function dissolveParcels(rings: LonLat[][]): ProjectOutline | null {
  const features = rings
    .map((ring) => closePositions(ring))
    .filter((ring) => ring.length >= 4)
    .map((ring) => polygon([ring]));
  if (!features.length) return null;
  try {
    const merged = features.length === 1 ? features[0] : union(featureCollection(features));
    if (!merged) return null;
    const geometry = merged.geometry;
    const coordinates = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    const parts = coordinates
      .map((part) => ({
        outer: fromPositions(part[0] ?? []),
        holes: part.slice(1).map((hole) => fromPositions(hole)).filter((hole) => hole.length >= 3),
      }))
      .filter((part) => part.outer.length >= 3);
    if (!parts.length) return null;
    return { parts, squareMeters: area(merged) };
  } catch {
    return null;
  }
}

export function geodesicAreaM2(ring: LonLat[]): number | null {
  const closed = closePositions(ring);
  if (closed.length < 4) return null;
  try {
    return area(polygon([closed]));
  } catch {
    return null;
  }
}
