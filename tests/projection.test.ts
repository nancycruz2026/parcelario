import { describe, expect, it } from 'vitest';
import { parseMeridian, projectToLatLon } from '../src/lib/projection';

/**
 * Santiago de Querétaro: 20°35′17″N, 100°23′17″W.
 * Este y norte UTM zona 14N (EPSG:32614) calculados con PROJ, no con proj4js.
 */
const LAT = 20 + 35 / 60 + 17 / 3600;
const LON = -(100 + 23 / 60 + 17 / 3600);
const EASTING = 355338.21369811945;
const NORTHING = 2277173.98760985;

describe('conversión UTM y TME', () => {
  it('regresa el punto conocido de Querétaro desde UTM zona 14 norte', () => {
    const point = projectToLatLon(EASTING, NORTHING, { mode: 'utm', zone: 14 });
    expect(point.lat).toBeCloseTo(LAT, 8);
    expect(point.lon).toBeCloseTo(LON, 8);
    expect(point.lat).toBeGreaterThan(20.5);
    expect(point.lat).toBeLessThan(20.7);
    expect(point.lon).toBeGreaterThan(-100.5);
    expect(point.lon).toBeLessThan(-100.2);
  });

  it('la zona UTM cambia el resultado', () => {
    const other = projectToLatLon(EASTING, NORTHING, { mode: 'utm', zone: 13 });
    expect(Math.abs(other.lon - LON)).toBeGreaterThan(1);
  });

  it('convierte TME ejidal GRS80 con meridiano, falso este y escala editables', () => {
    const point = projectToLatLon(261665.88075866926, 2276561.7214050284, {
      mode: 'tme',
      lon0: -100.5,
      k: 0.9996,
      x0: 250000,
      y0: 0,
    });
    expect(point.lat).toBeCloseTo(LAT, 8);
    expect(point.lon).toBeCloseTo(LON, 8);
  });

  it('lee el meridiano central como lo escriben los planos', () => {
    expect(parseMeridian('-99')).toBe(-99);
    expect(parseMeridian('100.5 O')).toBeCloseTo(-100.5, 8);
    expect(parseMeridian("100°30' W")).toBeCloseTo(-100.5, 8);
    expect(parseMeridian('99° O')).toBe(-99);
    expect(parseMeridian('99 E')).toBe(99);
    expect(parseMeridian('no es un meridiano')).toBeNull();
  });
});
