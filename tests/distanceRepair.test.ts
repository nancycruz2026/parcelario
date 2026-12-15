import { describe, expect, it } from 'vitest';
import { distanceRows, repairWithDistances } from '../src/lib/distanceRepair';

const TRUE = [
  [358753.942, 2287406.151],
  [358757.973, 2287405.748],
  [358957.303, 2287378.201],
  [359069.538, 2287262.921],
  [359072.327, 2287260.062],
  [359045.583, 2287205.385],
  [359042.089, 2287206.508],
  [358714.0, 2287312.0],
  [358714.793, 2287315.807],
  [358710.922, 2287316.958],
];
const DIST = [4.051, 201.224, 160.892, 3.994, 60.868, 3.67, 344.632, 3.889, 4.038, 99.026];

const placed = (list: number[][]) => list.map(([x, y], index) => ({ x, y, yPos: 40 + index * 31 }));
const rows = (values = DIST) => values.map((value, index) => ({ y: 40 + index * 31, values: [value] }));

describe('repairWithDistances', () => {
  it('deja intacta una tabla que ya cuadra', () => {
    const result = repairWithDistances(placed(TRUE), rows());
    expect(result.fixed).toEqual([]);
    expect(result.agreeing).toBe(10);
  });

  it('corrige un dígito mal leído en el este (9 leído como 0)', () => {
    const bad = TRUE.map((point) => [...point]);
    bad[0][0] = 358753.042;
    const result = repairWithDistances(placed(bad), rows());
    expect(result.fixed).toEqual([0]);
    expect(result.points[0].x).toBeCloseTo(358753.942, 3);
  });

  it('corrige un dígito del norte y otro del este en vértices distintos', () => {
    const bad = TRUE.map((point) => [...point]);
    bad[2][1] = 2287378.701;
    bad[7][0] = 358714.8;
    bad[7][0] = 358754.0;
    const result = repairWithDistances(placed(bad), rows());
    expect(result.points[2].y).toBeCloseTo(2287378.201, 3);
    expect(result.points[7].x).toBeCloseTo(358714.0, 3);
  });

  it('no toca un vértice cuando lo que está mal es la distancia impresa', () => {
    const wrong = [...DIST];
    wrong[2] = 162.892;
    const result = repairWithDistances(placed(TRUE), rows(wrong));
    expect(result.fixed).toEqual([]);
    expect(result.points[2].x).toBeCloseTo(358957.303, 3);
  });

  it('entiende la convención en la que la fila trae el vértice donde termina el lado', () => {
    const shifted = DIST.map((_, index) => DIST[(index - 1 + 10) % 10]);
    const bad = TRUE.map((point) => [...point]);
    bad[4][1] = 2287260.962;
    const result = repairWithDistances(placed(bad), rows(shifted));
    expect(result.points[4].y).toBeCloseTo(2287260.062, 3);
  });

  it('sin distancias no cambia nada', () => {
    const result = repairWithDistances(placed(TRUE), []);
    expect(result.fixed).toEqual([]);
  });
});

describe('distanceRows', () => {
  it('lee "4.051", "201,224" y "60868" y junta dos lecturas de la misma fila', () => {
    const word = (text: string, y: number) => ({ text, x0: 0, x1: 50, y0: y - 8, y1: y + 8 });
    const result = distanceRows([word('4.051', 40), word('201,224', 71), word('60868', 102)], [word('4.057', 41)]);
    expect(result.map((row) => row.values)).toEqual([[4.051, 4.057], [201.224], [60.868]]);
  });
});
