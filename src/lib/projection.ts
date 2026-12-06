import proj4 from 'proj4';
import type { UtmZone } from '../types';
import { parseCoord } from './numbers';

export type ProjectedCrs =
  | { mode: 'utm'; zone: UtmZone }
  | { mode: 'tme'; lon0: number; k: number; x0: number; y0: number };

export function utmDefinition(zone: UtmZone): string {
  return `+proj=utm +zone=${zone} +datum=WGS84 +units=m +no_defs`;
}

/** Ejidal Transverse Mercator on the GRS80 ellipsoid (ITRF92). */
export function tmeDefinition(crs: { lon0: number; k: number; x0: number; y0: number }): string {
  return `+proj=tmerc +lat_0=0 +lon_0=${crs.lon0} +k=${crs.k} +x_0=${crs.x0} +y_0=${crs.y0} +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`;
}

export function projectToLatLon(x: number, y: number, crs: ProjectedCrs): { lat: number; lon: number } {
  const def = crs.mode === 'utm' ? utmDefinition(crs.zone) : tmeDefinition(crs);
  const [lon, lat] = proj4(def, 'WGS84', [x, y]) as [number, number];
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error('No pude convertir esas coordenadas.');
  }
  return { lat, lon };
}

/**
 * Decimal degrees, west negative. Also accepts 99° O, 100°30' W, or 100.5 O.
 */
export function parseMeridian(input: string): number | null {
  const raw = input
    .trim()
    .replace(/,/g, '.')
    .replace(/º/g, '°')
    .replace(/′/g, "'")
    .replace(/″/g, '"')
    .replace(/\s+/g, ' ');
  if (!raw) return null;
  if (/^[+-]?\d+(?:\.\d+)?$/.test(raw)) {
    const n = Number(raw);
    return n >= -180 && n <= 180 ? n : null;
  }
  const match = raw.match(
    /^([+-]?\d+(?:\.\d+)?)(?:°\s*(\d+(?:\.\d+)?)?'?)?(?:\s*(\d+(?:\.\d+)?)?(?:"|'')?)?\s*([OEW])$/i,
  );
  if (!match) return null;
  const deg = Number(match[1]);
  const minutes = match[2] ? Number(match[2]) : 0;
  const seconds = match[3] ? Number(match[3]) : 0;
  if (minutes >= 60 || seconds >= 60) return null;
  let value = Math.abs(deg) + minutes / 60 + seconds / 3600;
  const letter = match[4].toUpperCase();
  if (letter === 'O' || letter === 'W' || deg < 0) value = -value;
  if (value < -180 || value > 180) return null;
  return value;
}

export function parseScale(input: string): number | null {
  const n = parseCoord(input);
  if (n == null || n <= 0 || n > 2) return null;
  return n;
}
