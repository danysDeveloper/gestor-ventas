import { vi } from 'vitest';
import { CommissionService } from './commission.service';
import { supabase } from '../../core/supabase.client';
import type { CommissionJoinRow } from '../../core/models/commission.model';

/**
 * Mock del módulo supabase.client, mismo patrón que order.service.spec:
 * `from(table)` devuelve un query builder encadenable que registra llamadas
 * y resuelve con la siguiente respuesta encolada para esa tabla.
 */
interface Call {
  table: string;
  method: string;
  args: unknown[];
}

const mocks = vi.hoisted(() => {
  const state = {
    queues: new Map<string, { data: unknown; error: unknown }[]>(),
    calls: [] as Call[],
  };

  const next = (table: string) => {
    const queue = state.queues.get(table) ?? [];
    return queue.length > 0 ? queue.shift()! : { data: null, error: null };
  };

  function createBuilder(table: string) {
    const rec =
      (method: string) =>
      (...args: unknown[]) => {
        state.calls.push({ table, method, args });
        return builder;
      };
    const terminal = (method: string) => {
      state.calls.push({ table, method, args: [] });
      return Promise.resolve(next(table));
    };
    const builder: Record<string, unknown> = {
      select: rec('select'),
      insert: rec('insert'),
      update: rec('update'),
      delete: rec('delete'),
      eq: rec('eq'),
      neq: rec('neq'),
      not: rec('not'),
      in: rec('in'),
      gte: rec('gte'),
      lte: rec('lte'),
      order: rec('order'),
      single: () => terminal('single'),
      maybeSingle: () => terminal('maybeSingle'),
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve(next(table)).then(resolve, reject),
    };
    return builder;
  }

  return { state, createBuilder };
});

const { state } = mocks;

const enqueue = (table: string, data: unknown, error: unknown = null) => {
  const queue = state.queues.get(table) ?? [];
  queue.push({ data, error });
  state.queues.set(table, queue);
};

const callsFor = (table: string, method: string) =>
  state.calls.filter((c) => c.table === table && c.method === method);

const joinRow = (over: Partial<CommissionJoinRow> = {}): CommissionJoinRow => ({
  id: 'comm-1',
  order_id: 'order-1',
  order_item_id: 'item-1',
  amount: 30,
  status: 'pending',
  settled_at: null,
  created_at: '2024-01-01T00:00:00Z',
  order: {
    id: 'order-1',
    customer_id: null,
    customer_name: 'Ana',
    channel_id: null,
    status: 'delivered',
    notes: null,
    subtotal: 200,
    commission_total: 30,
    total: 200,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
  },
  item: { product_name: 'Widget' },
  ...over,
});

const wholesaleOrderFixture = {
  id: 'wo-1',
  customer_id: null,
  customer_name: 'Carlos',
  customer_phone: null,
  channel_id: null,
  currency: 'USD',
  status: 'delivered',
  notes: null,
  subtotal: 1000,
  total: 1000,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
};

const importReservationFixture = {
  id: 'ir-1',
  customer_id: 'c-1',
  customer_name: 'Mipyme',
  offer_id: 'off-1',
  offer_name: 'Contenedores 20ft',
  status: 'cancelled',
  currency: 'USD',
  containers: 2,
  unit_price: 50000,
  total: 100000,
  reserve_amount: 10000,
  balance_amount: 90000,
  reserve_paid_at: null,
  balance_paid_at: null,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
};

describe('CommissionService', () => {
  let service: CommissionService;

  beforeEach(() => {
    state.queues.clear();
    state.calls.length = 0;
    vi.spyOn(supabase, 'from').mockImplementation(
      (table: string) => mocks.createBuilder(table) as never,
    );
    service = new CommissionService();
  });

  afterEach(() => vi.restoreAllMocks());

  describe('list', () => {
    it('consulta los tres orígenes con LEFT JOIN y mapea embeds', async () => {
      enqueue('commissions', [joinRow()], null);

      const result = await service.list();

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: 'comm-1',
        orderId: 'order-1',
        amount: 30,
        status: 'pending',
        productName: 'Widget',
        customerName: 'Ana',
        businessStatus: 'delivered',
        referenceId: 'order-1',
      });

      // Sin !inner: las comisiones de ventas mayoristas y reservas tienen
      // order_id NULL y un INNER JOIN las descartaría en PostgREST.
      const select = callsFor('commissions', 'select')[0].args[0];
      expect(select).toBe(
        '*, order:orders(*), wholesale_order:wholesale_orders(*), reservation:import_reservations(*), item:order_items(product_name), wholesale_item:wholesale_order_items(offer_name)',
      );
      expect(callsFor('commissions', 'not')).toHaveLength(0);
      expect(callsFor('commissions', 'neq')).toHaveLength(0);
    });

    it('excluye en cliente pedidos y ventas cancelled/returned', async () => {
      enqueue('commissions', [
        joinRow({ id: 'comm-ok' }),
        joinRow({
          id: 'comm-cancelled',
          order: { ...joinRow().order!, status: 'cancelled' },
        }),
        joinRow({
          id: 'comm-returned',
          order: { ...joinRow().order!, status: 'returned' },
        }),
        joinRow({
          id: 'comm-wholesale-cancelled',
          order_id: null,
          order_item_id: null,
          order: null,
          item: null,
          source: 'wholesale',
          wholesale_order_id: 'wo-1',
          wholesale_order: { ...wholesaleOrderFixture, status: 'cancelled' },
        }),
      ], null);

      const result = await service.list();

      expect(result.map((r) => r.id)).toEqual(['comm-ok']);
    });

    it('mapea orígenes mayorista e importación y excluye reservas canceladas', async () => {
      enqueue('commissions', [
        joinRow({
          id: 'comm-2',
          order_id: null,
          order_item_id: null,
          source: 'wholesale',
          wholesale_order_id: 'wo-1',
          order: null,
          item: null,
          wholesale_order: wholesaleOrderFixture,
          wholesale_item: { offer_name: 'Oferta X' },
        }),
        joinRow({
          id: 'comm-3',
          order_id: null,
          order_item_id: null,
          source: 'import',
          import_reservation_id: 'ir-1',
          order: null,
          item: null,
          reservation: importReservationFixture,
        }),
      ], null);

      const result = await service.list();

      // La reserva cancelada se excluye; la del origen wholesale se mapea.
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('comm-2');
      expect(result[0].source).toBe('wholesale');
      expect(result[0].customerName).toBe('Carlos');
      expect(result[0].businessStatus).toBe('delivered');
      expect(result[0].productName).toBe('Oferta X');
      expect(result[0].referenceId).toBe('wo-1');
    });

    it('aplica filtros de estado y rango de fechas cuando se indican', async () => {
      enqueue('commissions', [], null);

      await service.list({
        status: 'settled',
        from: '2024-01-01T00:00:00.000Z',
        to: '2024-01-31T23:59:59.999Z',
      });

      expect(callsFor('commissions', 'eq')).toContainEqual({
        table: 'commissions',
        method: 'eq',
        args: ['status', 'settled'],
      });
      expect(callsFor('commissions', 'gte')).toContainEqual({
        table: 'commissions',
        method: 'gte',
        args: ['created_at', '2024-01-01T00:00:00.000Z'],
      });
      expect(callsFor('commissions', 'lte')).toContainEqual({
        table: 'commissions',
        method: 'lte',
        args: ['created_at', '2024-01-31T23:59:59.999Z'],
      });
    });

    it('sin filtros no aplica eq/gte/lte', async () => {
      enqueue('commissions', [], null);

      await service.list();

      expect(callsFor('commissions', 'eq')).toHaveLength(0);
      expect(callsFor('commissions', 'gte')).toHaveLength(0);
      expect(callsFor('commissions', 'lte')).toHaveLength(0);
    });
  });

  describe('settle', () => {
    it('marca settled con settled_at y solo toca pending', async () => {
      enqueue('commissions', null, null);

      await service.settle(['comm-1', 'comm-2']);

      const update = callsFor('commissions', 'update')[0].args[0] as Record<
        string,
        unknown
      >;
      expect(update['status']).toBe('settled');
      expect(typeof update['settled_at']).toBe('string');

      const calls = state.calls.filter((c) => c.table === 'commissions');
      expect(calls).toContainEqual({ table: 'commissions', method: 'in', args: ['id', ['comm-1', 'comm-2']] });
      expect(calls).toContainEqual({ table: 'commissions', method: 'eq', args: ['status', 'pending'] });
    });

    it('con lista vacía no hace ninguna llamada', async () => {
      await service.settle([]);
      expect(callsFor('commissions', 'update')).toHaveLength(0);
    });
  });

  describe('unsettle', () => {
    it('revierte a pending con settled_at null y solo toca settled', async () => {
      enqueue('commissions', null, null);

      await service.unsettle(['comm-1']);

      expect(callsFor('commissions', 'update')[0].args[0]).toEqual({
        status: 'pending',
        settled_at: null,
      });
      const calls = state.calls.filter((c) => c.table === 'commissions');
      expect(calls).toContainEqual({ table: 'commissions', method: 'in', args: ['id', ['comm-1']] });
      expect(calls).toContainEqual({ table: 'commissions', method: 'eq', args: ['status', 'settled'] });
    });
  });
});
