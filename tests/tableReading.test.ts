import { describe, expect, it } from 'vitest';
import { voteColumn } from '../src/lib/columnVote';
import { findColumnsByWords } from '../src/lib/tableWords';

const word = (text: string, x0: number, y: number, width = 90) => ({ text, x0, x1: x0 + width, y0: y - 8, y1: y + 8 });

describe('voteColumn', () => {
  it('vota dígito por dígito entre tres lecturas de la misma columna', () => {
    const reads = [
      [word('358,957.303', 0, 40), word('359,069.538', 0, 80)],
      [word('358,057.303', 0, 41), word('359,069.538', 0, 81)],
      [word('358,957.303', 0, 39), word('389,069.538', 0, 79)],
    ];
    const rows = voteColumn(reads, 'east');
    expect(rows.map((row) => row.value)).toEqual([358957.303, 359069.538]);
    expect(rows[0].alts).toEqual([358057.303]);
  });

  it('no cuenta como lectura la que trae dígitos de más o de menos', () => {
    const rows = voteColumn([[word('358.057.3053', 0, 40)], [word('358,957.303', 0, 40)]], 'east');
    expect(rows.map((row) => row.value)).toEqual([358957.303]);
  });

  it('lee las comas y los puntos como lo que sean: lo que cuenta son los dígitos', () => {
    const rows = voteColumn([[word('2,287,406,151', 0, 40)], [word('2.287.406.151', 0, 40)]], 'north');
    expect(rows[0].value).toBe(2287406.151);
  });
});

describe('findColumnsByWords', () => {
  const rows = Array.from({ length: 8 }, (_, index) => 100 + index * 31);
  const words = [
    ...rows.map((y, index) => word(`3${58 + index},753.942`, 450, y)),
    ...rows.map((y) => word('2,287,406.151', 570, y, 110)),
    ...rows.map((y) => word(`${3 + (y % 5)}.051`, 350, y, 55)),
    word('03-90-52.291', 1400, 250),
  ];

  it('encuentra las columnas este y norte, y la de distancias a su izquierda', () => {
    const found = findColumnsByWords(words);
    expect(found).not.toBeNull();
    expect(found!.east[0]).toBe(450);
    expect(found!.north[0]).toBe(570);
    expect(found!.distance).toBeDefined();
    expect(found!.distance![1]).toBeLessThan(450);
    expect(found!.top).toBeLessThan(100);
    expect(found!.bottom).toBeGreaterThan(100 + 7 * 31);
  });

  it('no inventa una tabla cuando solo hay unos cuantos números sueltos', () => {
    expect(findColumnsByWords(words.slice(0, 3))).toBeNull();
  });
});
