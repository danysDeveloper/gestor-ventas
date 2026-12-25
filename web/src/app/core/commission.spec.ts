import { describe, expect, it } from 'vitest';
import { calculateLineCommission, roundMoney } from './commission';

describe('roundMoney', () => {
  it('redondea a 2 decimales', () => {
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(2.675)).toBe(2.68);
    expect(roundMoney(10)).toBe(10);
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
  });
});

describe('calculateLineCommission', () => {
  it('percent: line_total * value / 100', () => {
    expect(
      calculateLineCommission({ commissionType: 'percent', commissionValue: 15 }, 100, 2),
    ).toBe(30);
  });

  it('percent: redondeo a 2 decimales (review focus: 199.99 × 15%)', () => {
    expect(
      calculateLineCommission({ commissionType: 'percent', commissionValue: 15 }, 199.99, 1),
    ).toBe(30);
  });

  it('percent: con cantidad multiplica por qty antes del porcentaje', () => {
    // 33.33 × 3 = 99.99 → 10% = 10.00
    expect(
      calculateLineCommission({ commissionType: 'percent', commissionValue: 10 }, 33.33, 3),
    ).toBe(10);
  });

  it('percent: 0% da comisión 0', () => {
    expect(
      calculateLineCommission({ commissionType: 'percent', commissionValue: 0 }, 50, 4),
    ).toBe(0);
  });

  it('fixed: value * qty', () => {
    expect(
      calculateLineCommission({ commissionType: 'fixed', commissionValue: 5 }, 100, 3),
    ).toBe(15);
  });

  it('fixed: redondea a 2 decimales', () => {
    expect(
      calculateLineCommission({ commissionType: 'fixed', commissionValue: 4.99 }, 10, 1),
    ).toBe(4.99);
    expect(
      calculateLineCommission({ commissionType: 'fixed', commissionValue: 0.1 }, 1, 3),
    ).toBe(0.3);
  });

  it('cantidad 0 da comisión 0', () => {
    expect(
      calculateLineCommission({ commissionType: 'percent', commissionValue: 50 }, 100, 0),
    ).toBe(0);
    expect(
      calculateLineCommission({ commissionType: 'fixed', commissionValue: 10 }, 100, 0),
    ).toBe(0);
  });
});
