import { describe, expect, it } from 'vitest';
import { parseSuperficie, superficieLine } from '../src/lib/superficie';

describe('superficie h-aa-cc', () => {
  it('convierte 10-20-32.230 a 10.203223 ha', () => {
    const parsed = parseSuperficie('10-20-32.230');
    expect(parsed).not.toBeNull();
    expect(parsed?.hectaresText).toBe('10.203223');
    expect(parsed?.canonical).toBe('10-20-32.230');
    expect(parsed?.squareMeters).toBeCloseTo(102032.23, 3);
    expect(superficieLine('10-20-32.230')).toBe('10.203223 ha (10-20-32.230)');
  });

  it('acepta coma decimal, espacios y el texto con unidades', () => {
    expect(parseSuperficie('10 - 20 - 32,230')?.hectaresText).toBe('10.203223');
    expect(parseSuperficie('10 ha 20 a 32.230')?.canonical).toBe('10-20-32.230');
    expect(parseSuperficie('2-42-00')?.hectaresText).toBe('2.42');
    expect(parseSuperficie('2-42-00')?.squareMeters).toBe(24200);
  });

  it('rechaza texto que no es superficie', () => {
    expect(parseSuperficie('diez hectáreas')).toBeNull();
    expect(parseSuperficie('')).toBeNull();
  });
});
