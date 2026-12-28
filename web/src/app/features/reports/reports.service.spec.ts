import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '../../core/supabase.client';
import { toIsoRange } from '../../core/finance';
import { ReportsService } from './reports.service';
import type { CommissionService } from '../commissions/commission.service';
import type { ScammerService } from '../scammers/scammer.service';
import type { CommissionEntry } from '../../core/models/commission.model';
import type { Scammer } from '../../core/scammer';

interface Call {
  table: string;
  method: string;
  args: unknown[];
}

const state = {
  results: new Map<string, { data: unknown; error: unknown }>(),
  calls: [] as Call[],
};

const result = (table: string) => state.results.get(table) ?? { data: [], error: null };

function createBuilder(table: string) {
  const rec =
    (method: string) =>
    (...args: unknown[]) => {
      state.calls.push({ table, method, args });
      return builder;
    };
  const builder: Record<string, unknown> = {
    select: rec('select'),
    gte: rec('gte'),
    lte: rec('lte'),
    then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
      Promise.resolve(result(table)).then(resolve, reject),
  };
  return builder;
}

beforeEach(() => {
  state.calls.length = 0;
  state.results.clear();
  vi.spyOn(supabase, 'from').mockImplementation(
    (table: string) => createBuilder(table) as never,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

const commission = (over: Partial<CommissionEntry> = {}): CommissionEntry => ({
  id: 'c1',
  source: 'order',
  referenceId: 'o1',
  amount: 15,
  status: 'settled',
  currency: 'USD',
  createdAt: '2025-01-10T10:00:00Z',
  settledAt: '2025-01-11T10:00:00Z',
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

function setup() {
  const commissionService = { list: vi.fn().mockResolvedValue([commission()]) };
  const scammerService = { list: vi.fn().mockResolvedValue([scammer()]) };
  const service = new ReportsService(
    commissionService as unknown as CommissionService,
    scammerService as unknown as ScammerService,
  );
  return { service, commissionService, scammerService };
}

describe('ReportsService', () => {
  it('consulta las tres tablas con el rango ISO inclusivo', async () => {
    const { service } = setup();
    const from = new Date(2025, 0, 1);
    const to = new Date(2025, 0, 31);
    const { fromIso, toIso } = toIsoRange(from, to);

    await service.report(from, to);

    for (const table of ['orders', 'wholesale_orders', 'import_reservations']) {
      const gte = state.calls.find((c) => c.table === table && c.method === 'gte');
      const lte = state.calls.find((c) => c.table === table && c.method === 'lte');
      expect(gte?.args).toEqual(['created_at', fromIso]);
      expect(lte?.args).toEqual(['created_at', toIso]);
    }
    expect(state.calls.map((c) => c.table)).toEqual(
      expect.arrayContaining(['orders', 'wholesale_orders', 'import_reservations']),
    );
  });

  it('mapea las filas y construye el informe', async () => {
    const { service } = setup();
    state.results.set('orders', {
      data: [{ id: 'o1', status: 'delivered', total: '100.50', created_at: '2025-01-10T10:00:00' }],
      error: null,
    });
    state.results.set('wholesale_orders', {
      data: [
        { id: 'w1', status: 'pending', currency: 'CUP', total: 2000, created_at: '2025-01-11T10:00:00' },
      ],
      error: null,
    });
    state.results.set('import_reservations', {
      data: [
        { id: 'r1', status: 'reserved', currency: 'USD', total: 300, created_at: '2025-01-12T10:00:00' },
      ],
      error: null,
    });

    const report = await service.report(new Date(2025, 0, 1), new Date(2025, 0, 31));

    expect(report.sales.USD).toEqual({ retail: 100.5, wholesaleNormal: 0, import: 300, total: 400.5 });
    expect(report.sales.CUP).toEqual({ retail: 0, wholesaleNormal: 2000, import: 0, total: 2000 });
    expect(report.commissions.USD.settled).toBe(15);
    expect(report.counts).toEqual({
      retailOrders: 1,
      wholesaleOrders: 1,
      importReservations: 1,
      scamReports: 1,
    });
    expect(report.scams.map((s) => s.id)).toEqual(['s1']);
  });

  it('propaga un error de Supabase', async () => {
    const { service } = setup();
    state.results.set('orders', { data: null, error: { message: 'boom' } });
    await expect(service.report(new Date(2025, 0, 1), new Date(2025, 0, 31))).rejects.toThrow('boom');
  });
});
