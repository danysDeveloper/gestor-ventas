import { describe, expect, it } from 'vitest';
import { CURRENCIES, formatMoney } from './money';

describe('formatMoney', () => {
  it('formatea USD con separador de miles y 2 decimales', () => {
    expect(formatMoney(1234.5, 'USD')).toBe('USD 1,234.50');
  });

  it('formatea CUP con 2 decimales', () => {
    expect(formatMoney(0, 'CUP')).toBe('CUP 0.00');
  });

  it('coloca el signo negativo antes del código de moneda', () => {
    expect(formatMoney(-50, 'USD')).toBe('-USD 50.00');
    expect(formatMoney(-1234.5, 'CUP')).toBe('-CUP 1,234.50');
  });

  it('redondea a 2 decimales', () => {
    expect(formatMoney(1234.567, 'USD')).toBe('USD 1,234.57');
  });

  it('expone las monedas soportadas', () => {
    expect(CURRENCIES).toEqual(['USD', 'CUP']);
  });
});
