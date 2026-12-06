import { describe, expect, it } from 'vitest';
import { assessDraft } from '../src/lib/assess';
import { emptyDraft } from '../src/lib/draft';
import {
  duplicateVertices,
  edgesCross,
  interiorPoint,
  pointInPolygon,
  ringArea,
} from '../src/lib/polygon';

describe('polígono', () => {
  it('mide el área y no cuenta dos veces el vértice de cierre', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(ringArea(square)).toBeCloseTo(10000, 6);
    expect(ringArea([...square, square[0]])).toBeCloseTo(10000, 6);
  });

  it('detecta lados cruzados y vértices repetidos', () => {
    expect(
      edgesCross([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
        { x: 1, y: 0 },
      ]),
    ).toBe(true);
    expect(
      edgesCross([
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ]),
    ).toBe(false);
    expect(
      duplicateVertices([
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
      ]),
    ).toEqual([[2, 3]]);
    expect(
      duplicateVertices([
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 0 },
      ]),
    ).toEqual([]);
  });

  it('elige un punto interior aunque el centroide caiga fuera', () => {
    const dart = [
      { x: 0, y: 0 },
      { x: 3, y: 1 },
      { x: 0, y: 2 },
      { x: 1, y: 1 },
    ];
    const inside = interiorPoint(dart);
    expect(inside).not.toBeNull();
    expect(pointInPolygon(inside!, dart)).toBe(true);
  });

  it('compara una hectárea UTM en Querétaro con la superficie declarada', () => {
    const draft = emptyDraft();
    draft.numeroParcela = '317';
    draft.superficie = '1-00-00';
    draft.vertices = [
      { id: '1', label: '1', x: '355000', y: '2277000' },
      { id: '2', label: '2', x: '355100', y: '2277000' },
      { id: '3', label: '3', x: '355100', y: '2277100' },
      { id: '4', label: '4', x: '355000', y: '2277100' },
    ];
    const assessment = assessDraft(draft);
    expect(assessment.errors).toEqual([]);
    expect(assessment.computedM2).toBeCloseTo(10000, 3);
    expect(assessment.diffM2).toBeCloseTo(0, 3);
    expect(assessment.interior?.lat).toBeGreaterThan(20);
    expect(assessment.interior?.lon).toBeLessThan(-99);
    expect(assessment.warnings.some((warning) => warning.includes('no coinciden'))).toBe(false);
  });
});
