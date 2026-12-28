import { describe, expect, it } from 'vitest';
import {
  MAX_DAILY_POINTS,
  buildReport,
  localDateKey,
  localMonthKey,
  type ReportInput,
  type ReportOrder,
  type ReportReservation,
  type ReportWholesaleOrder,
} from './reports';
import type { CommissionEntry } from './models/commission.model';
import type { Scammer } from './scammer';

const order = (over: Partial<ReportOrder> = {}): ReportOrder => ({
  id: 'o1',
  status: 'pending',
  total: 100,
  createdAt: '2025-01-10T10:00:00Z',
  ...over,
});

const wholesale = (over: Partial<ReportWholesaleOrder> = {}): ReportWholesaleOrder => ({
  id: 'w1',
  status: 'delivered',
  currency: 'USD',
  total: 200,
  createdAt: '2025-01-11T10:00:00Z',
  ...over,
});

const reservation = (over: Partial<ReportReservation> = {}): ReportReservation => ({
  id: 'r1',
  status: 'reserved',
  currency: 'USD',
  total: 300,
  createdAt: '2025-01-12T10:00:00Z',
  ...over,
});

const commission = (over: Partial<CommissionEntry> = {}): CommissionEntry => ({
  id: 'c1',
  source: 'order',
  referenceId: 'o1',
  amount: 10,
  status: 'settled',
  currency: 'USD',
  createdAt: '2025-01-10T10:00:00Z',
  settledAt: '2025-01-12T10:00:00Z',
  ...over,
});

const scammer = (over: Partial<Scammer> = {}): Scammer => ({
  id: 's1',
  name: 'Juan Pérez',
  phones: ['55551234'],
  phonesNormalized: ['55551234'],
  reportedAt: '2025-01-15',
  createdAt: '2025-01-15T00:00:00Z',
  updatedAt: '2025-01-15T00:00:00Z',
  ...over,
});

const input = (over: Partial<ReportInput> = {}): ReportInput => ({
  orders: [],
  wholesaleOrders: [],
  reservations: [],
  commissions: [],
  scammers: [],
  from: new Date(2025, 0, 1),
  to: new Date(2025, 0, 31),
  ...over,
});

describe('buildReport', () => {
  it('separa minorista (siempre USD), mayorista normal e importación por moneda', () => {
    const report = buildReport(
      input({
        orders: [order({ total: 100 })],
        wholesaleOrders: [
          wholesale({ id: 'w1', currency: 'USD', total: 200 }),
          wholesale({ id: 'w2', currency: 'CUP', total: 2000 }),
        ],
        reservations: [reservation({ currency: 'CUP', total: 5000 })],
      }),
    );

    expect(report.sales.USD).toEqual({ retail: 100, wholesaleNormal: 200, import: 0, total: 300 });
    expect(report.sales.CUP).toEqual({ retail: 0, wholesaleNormal: 2000, import: 5000, total: 7000 });
    expect(report.counts).toEqual({
      retailOrders: 1,
      wholesaleOrders: 2,
      importReservations: 1,
      scamReports: 0,
    });
  });

  it('excluye de los montos los negocios cancelados o devueltos pero los cuenta', () => {
    const report = buildReport(
      input({
        orders: [
          order({ id: 'o1', status: 'cancelled', total: 100 }),
          order({ id: 'o2', status: 'returned', total: 50 }),
        ],
        wholesaleOrders: [wholesale({ status: 'cancelled', total: 200 })],
        reservations: [reservation({ status: 'cancelled', total: 300 })],
      }),
    );

    expect(report.sales.USD.total).toBe(0);
    expect(report.counts).toEqual({
      retailOrders: 2,
      wholesaleOrders: 1,
      importReservations: 1,
      scamReports: 0,
    });
  });

  it('redondea los totales a 2 decimales', () => {
    const report = buildReport(
      input({ orders: [order({ total: 0.1 }), order({ id: 'o2', total: 0.2 })] }),
    );
    expect(report.sales.USD.retail).toBe(0.3);
    expect(report.sales.USD.total).toBe(0.3);
  });

  it('agrupa las ventas por día local del rango', () => {
    const report = buildReport(
      input({
        orders: [order({ createdAt: '2025-01-10T12:00:00' })],
        wholesaleOrders: [
          wholesale({ createdAt: '2025-01-10T13:00:00', currency: 'CUP', total: 40 }),
          wholesale({ id: 'w2', createdAt: '2025-01-12T08:00:00', currency: 'USD', total: 60 }),
        ],
      }),
    );

    expect(report.byDay).toHaveLength(31);
    const day10 = report.byDay.find((p) => p.date === '2025-01-10');
    const day12 = report.byDay.find((p) => p.date === '2025-01-12');
    expect(day10).toEqual({ date: '2025-01-10', usd: 100, cup: 40 });
    expect(day12).toEqual({ date: '2025-01-12', usd: 60, cup: 0 });
  });

  it('agrupa por mes cuando el rango supera el máximo de puntos diarios', () => {
    const from = new Date(2024, 0, 1);
    const to = new Date(2024, 0, 1);
    to.setDate(to.getDate() + MAX_DAILY_POINTS);

    const report = buildReport(
      input({ from, to, orders: [order({ createdAt: '2024-01-10T10:00:00' })] }),
    );

    expect(report.byDay).toEqual([{ date: '2024-01', usd: 100, cup: 0 }]);
  });

  it('suma comisiones cobradas por settled_at y pendientes por created_at', () => {
    const report = buildReport(
      input({
        commissions: [
          commission({ id: 'c1', amount: 10, currency: 'USD', settledAt: '2025-01-15T10:00:00Z' }),
          commission({ id: 'c2', amount: 20, currency: 'USD', settledAt: '2024-12-31T10:00:00Z' }),
          commission({ id: 'c3', amount: 5, currency: 'CUP', settledAt: '2025-01-20T10:00:00Z', source: 'wholesale' }),
          commission({
            id: 'c4',
            amount: 7,
            status: 'pending',
            createdAt: '2025-01-09T10:00:00Z',
            settledAt: undefined,
          }),
          commission({
            id: 'c5',
            amount: 9,
            status: 'pending',
            createdAt: '2024-12-01T10:00:00Z',
            settledAt: undefined,
          }),
        ],
      }),
    );

    expect(report.commissions.USD).toEqual({
      settled: 10,
      pending: 7,
      bySource: { order: 10, wholesale: 0, import: 0 },
    });
    expect(report.commissions.CUP).toEqual({
      settled: 5,
      pending: 0,
      bySource: { order: 0, wholesale: 5, import: 0 },
    });
  });

  it('descarta comisiones de negocios cancelados o devueltos', () => {
    const report = buildReport(
      input({
        commissions: [
          commission({ id: 'c1', businessStatus: 'cancelled', amount: 100 }),
          commission({ id: 'c2', businessStatus: 'returned', amount: 50 }),
          commission({ id: 'c3', source: 'import', businessStatus: 'cancelled', amount: 25 }),
        ],
      }),
    );

    expect(report.commissions.USD.settled).toBe(0);
  });

  it('cuenta los reportes de estafa por reported_at dentro del rango', () => {
    const report = buildReport(
      input({
        scammers: [
          scammer({ id: 's1', reportedAt: '2025-01-15' }),
          scammer({ id: 's2', reportedAt: '2025-01-01' }),
          scammer({ id: 's3', reportedAt: '2024-12-31' }),
        ],
      }),
    );

    expect(report.counts.scamReports).toBe(2);
    expect(report.scams.map((s) => s.id)).toEqual(['s1', 's2']);
  });

  it('devuelve un informe vacío si el rango está invertido', () => {
    const report = buildReport(input({ from: new Date(2025, 1, 1), to: new Date(2025, 0, 1) }));
    expect(report.sales.USD.total).toBe(0);
    expect(report.byDay).toEqual([]);
    expect(report.counts.scamReports).toBe(0);
  });
});

describe('claves de fecha', () => {
  it('convierte timestamps ISO a día y mes locales', () => {
    expect(localDateKey('2025-01-10T10:00:00')).toBe('2025-01-10');
    expect(localMonthKey('2025-01-10T10:00:00')).toBe('2025-01');
    expect(localDateKey('no-es-fecha')).toBeUndefined();
    expect(localMonthKey('no-es-fecha')).toBeUndefined();
  });
});
