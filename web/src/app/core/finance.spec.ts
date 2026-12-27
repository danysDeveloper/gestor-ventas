import { describe, expect, it } from 'vitest';
import {
  buildFinanceSummary,
  currentMonthRange,
  endOfDay,
  expenseToMovement,
  sortMovementsDesc,
  startOfDay,
  toExpenseDateRange,
  toIsoRange,
  type FinanceMovement,
} from './finance';
import type { Expense } from './models/expense.model';

describe('rangos de fecha financieros (bordes inclusivos)', () => {
  it('startOfDay devuelve las 00:00:00.000 locales', () => {
    const d = new Date(2025, 0, 15, 13, 45, 30, 123);
    const s = startOfDay(d);
    expect(s.getHours()).toBe(0);
    expect(s.getMinutes()).toBe(0);
    expect(s.getSeconds()).toBe(0);
    expect(s.getMilliseconds()).toBe(0);
    expect(s.getDate()).toBe(15);
  });

  it('endOfDay devuelve las 23:59:59.999 locales (borde `to` inclusivo)', () => {
    const d = new Date(2025, 0, 31, 8, 0, 0, 0);
    const e = endOfDay(d);
    expect(e.getHours()).toBe(23);
    expect(e.getMinutes()).toBe(59);
    expect(e.getSeconds()).toBe(59);
    expect(e.getMilliseconds()).toBe(999);
    expect(e.getDate()).toBe(31);
  });

  it('toIsoRange incluye todo el día `to` en el timestamp', () => {
    const { fromIso, toIso } = toIsoRange(
      new Date(2025, 0, 1),
      new Date(2025, 0, 31),
    );
    expect(fromIso).toBe(new Date(2025, 0, 1, 0, 0, 0, 0).toISOString());
    expect(toIso).toBe(new Date(2025, 0, 31, 23, 59, 59, 999).toISOString());
    // Una comisión cobrada a las 23:59 del último día entra en el rango.
    const lastMinute = new Date(2025, 0, 31, 23, 59, 0).toISOString();
    expect(lastMinute <= toIso).toBe(true);
  });

  it('toExpenseDateRange produce YYYY-MM-DD inclusivos en ambos bordes', () => {
    const r = toExpenseDateRange(new Date(2025, 2, 1), new Date(2025, 2, 31));
    expect(r).toEqual({ fromDate: '2025-03-01', toDate: '2025-03-31' });
  });

  it('un gasto el primer y el último día del rango queda dentro (mismo día)', () => {
    // from == to: el gasto de ese día debe incluirse (gte y lte iguales).
    const d = new Date(2025, 5, 15);
    const r = toExpenseDateRange(d, d);
    expect(r.fromDate).toBe('2025-06-15');
    expect(r.toDate).toBe('2025-06-15');
  });

  it('currentMonthRange devuelve del día 1 al último día del mes', () => {
    const now = new Date(2025, 1, 10); // febrero 2025 (28 días, no bisiesto)
    const { from, to } = currentMonthRange(now);
    expect(from.getFullYear()).toBe(2025);
    expect(from.getMonth()).toBe(1);
    expect(from.getDate()).toBe(1);
    expect(to.getDate()).toBe(28);
    expect(to.getMonth()).toBe(1);
  });
});

describe('buildFinanceSummary', () => {
  it('resumen por moneda: netos independientes y pendientes fuera del neto', () => {
    const s = buildFinanceSummary({
      commissionsCollected: [
        { amount: 150.5, currency: 'USD' },
        { amount: 200, currency: 'CUP' },
      ],
      commissionsPending: [{ amount: 80, currency: 'USD' }],
      expenses: [
        { amount: 40.25, currency: 'USD' },
        { amount: 500, currency: 'CUP' },
      ],
    });
    expect(s.USD).toEqual({
      commissionsCollected: 150.5,
      commissionsPending: 80,
      expenses: 40.25,
      net: 110.25,
    });
    expect(s.CUP).toEqual({
      commissionsCollected: 200,
      commissionsPending: 0,
      expenses: 500,
      net: -300,
    });
  });

  it('redondea a 2 decimales', () => {
    const s = buildFinanceSummary({
      commissionsCollected: [{ amount: 10.005, currency: 'USD' }],
      commissionsPending: [],
      expenses: [],
    });
    expect(s.USD.commissionsCollected).toBe(10.01);
  });
});

describe('expenseToMovement / sortMovementsDesc', () => {
  const expense: Expense = {
    id: 'e1',
    category: 'Compra',
    amount: 25,
    description: 'Mercadería',
    expenseDate: '2025-03-10',
    currency: 'USD',
    createdAt: 't',
    updatedAt: 't',
  };

  it('mapea un gasto a movimiento kind=expense con fecha anclada a mediodía', () => {
    const m = expenseToMovement(expense);
    expect(m.kind).toBe('expense');
    expect(m.amount).toBe(25);
    expect(m.label).toBe('Mercadería');
    expect(m.detail).toBe('Compra');
    expect(m.date).toBe('2025-03-10T12:00:00.000Z');
    expect(m.currency).toBe('USD');
  });

  it('usa la categoría como label si no hay descripción', () => {
    const m = expenseToMovement({ ...expense, description: undefined });
    expect(m.label).toBe('Compra');
    expect(m.detail).toBeUndefined();
  });

  it('ordena movimientos por fecha descendente', () => {
    const a: FinanceMovement = { id: 'a', kind: 'expense', date: '2025-01-01T12:00:00.000Z', label: 'a', amount: 1, currency: 'USD' };
    const b: FinanceMovement = { id: 'b', kind: 'expense', date: '2025-03-01T12:00:00.000Z', label: 'b', amount: 1, currency: 'USD' };
    const c: FinanceMovement = { id: 'c', kind: 'expense', date: '2025-02-01T12:00:00.000Z', label: 'c', amount: 1, currency: 'USD' };
    expect(sortMovementsDesc([a, b, c]).map((m) => m.id)).toEqual(['b', 'c', 'a']);
  });
});
