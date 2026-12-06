import { area } from '@turf/area';
import { polygon } from '@turf/helpers';
import { describe, expect, it } from 'vitest';
import { dissolveParcels } from '../src/lib/union';

const square = (x: number, y: number, size: number) => [
  { lon: x, lat: y },
  { lon: x + size, lat: y },
  { lon: x + size, lat: y + size },
  { lon: x, lat: y + size },
];

describe('contorno del proyecto', () => {
  it('une dos cuadrados que comparten un lado en un solo contorno', () => {
    const left = square(0, 0, 1);
    const right = square(1, 0, 1);
    const outline = dissolveParcels([left, right]);
    expect(outline).not.toBeNull();
    expect(outline?.parts).toHaveLength(1);
    const width = Math.max(...outline!.parts[0].outer.map((point) => point.lon)) - Math.min(...outline!.parts[0].outer.map((point) => point.lon));
    expect(width).toBeCloseTo(2, 6);
    const alone = area(polygon([[...left.map((point) => [point.lon, point.lat]), [left[0].lon, left[0].lat]]]));
    expect(outline!.squareMeters).toBeGreaterThan(alone * 1.9);
    expect(outline!.squareMeters).toBeLessThan(alone * 2.1);
  });

  it('el contorno de cuadrados encimados es menor que la suma', () => {
    const base = square(0, 0, 1);
    const overlap = square(0.5, 0, 1);
    const outline = dissolveParcels([base, overlap]);
    const baseArea = area(polygon([[...base.map((point) => [point.lon, point.lat]), [base[0].lon, base[0].lat]]]));
    const overlapArea = area(polygon([[...overlap.map((point) => [point.lon, point.lat]), [overlap[0].lon, overlap[0].lat]]]));
    expect(outline).not.toBeNull();
    expect(outline!.squareMeters).toBeLessThan(baseArea + overlapArea - 1);
    expect(outline!.squareMeters).toBeGreaterThan(baseArea);
  });
});
