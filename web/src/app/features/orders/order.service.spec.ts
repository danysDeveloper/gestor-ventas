import { vi } from 'vitest';
import { OrderService } from './order.service';
import { supabase } from '../../core/supabase.client';
import type { OrderInput, OrderItemInput, OrderItemRow, OrderRow } from '../../core/models/order.model';

/**
 * Mock del módulo supabase.client: `from(table)` devuelve un query builder
 * encadenable que registra cada llamada y resuelve con la siguiente
 * respuesta encolada para esa tabla (`{ data, error }`).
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

// `vi.mock` no está soportado para imports relativos en el unit-test de
// Angular; se espía `supabase.from` directamente (el servicio lo llama por
// query, así que cada llamada crea un builder nuevo del mock).

const enqueue = (table: string, data: unknown, error: unknown = null) => {
  const queue = state.queues.get(table) ?? [];
  queue.push({ data, error });
  state.queues.set(table, queue);
};

const callsFor = (table: string, method: string) =>
  state.calls.filter((c) => c.table === table && c.method === method);

const orderRow = (over: Partial<OrderRow> = {}): OrderRow => ({
  id: 'order-1',
  customer_id: 'cust-1',
  customer_name: 'Ana',
  channel_id: null,
  status: 'pending',
  notes: null,
  subtotal: 0,
  commission_total: 0,
  total: 0,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  ...over,
});

const itemRow = (over: Partial<OrderItemRow> = {}): OrderItemRow => ({
  id: 'item-1',
  order_id: 'order-1',
  product_id: 'prod-1',
  product_name: 'Widget',
  unit_price: 100,
  quantity: 2,
  commission_amount: 30,
  created_at: '2024-01-01T00:00:00Z',
  ...over,
});

const itemInput = (over: Partial<OrderItemInput> = {}): OrderItemInput => ({
  productId: 'prod-1',
  productName: 'Widget',
  unitPrice: 100,
  quantity: 2,
  commissionType: 'percent',
  commissionValue: 15,
  ...over,
});

const orderInput: OrderInput = {
  customerId: 'cust-1',
  customerName: 'Ana',
  items: [
    itemInput(), // 100*2 → line 200, 15% → 30
    itemInput({
      productId: 'prod-2',
      productName: 'Fijo',
      unitPrice: 50,
      quantity: 3,
      commissionType: 'fixed',
      commissionValue: 5, // 5*3 → 15
    }),
  ],
};

describe('OrderService', () => {
  let service: OrderService;

  beforeEach(() => {
    state.queues.clear();
    state.calls.length = 0;
    vi.spyOn(supabase, 'from').mockImplementation(
      (table: string) => mocks.createBuilder(table) as never,
    );
    service = new OrderService();
  });

  afterEach(() => vi.restoreAllMocks());

  describe('create', () => {
    it('inserta order → items → commissions con montos y totales correctos', async () => {
      enqueue('orders', orderRow({ id: 'order-new' }), null);
      enqueue(
        'order_items',
        [
          itemRow({ id: 'item-1', commission_amount: 30 }),
          itemRow({ id: 'item-2', product_name: 'Fijo', unit_price: 50, quantity: 3, commission_amount: 15 }),
        ],
        null,
      );
      enqueue('commissions', null, null);

      const result = await service.create(orderInput);

      expect(result.id).toBe('order-new');

      const orderInsert = callsFor('orders', 'insert')[0].args[0] as Record<string, unknown>;
      expect(orderInsert).toMatchObject({
        customer_id: 'cust-1',
        customer_name: 'Ana',
        status: 'pending',
        subtotal: 350, // 200 + 150
        commission_total: 45, // 30 + 15
        total: 350,
      });

      const itemsInsert = callsFor('order_items', 'insert')[0].args[0] as Record<string, unknown>[];
      expect(itemsInsert).toHaveLength(2);
      expect(itemsInsert[0]).toMatchObject({ order_id: 'order-new', commission_amount: 30 });
      expect(itemsInsert[1]).toMatchObject({ order_id: 'order-new', commission_amount: 15 });

      const commInsert = callsFor('commissions', 'insert')[0].args[0] as Record<string, unknown>[];
      expect(commInsert).toEqual([
        { order_id: 'order-new', order_item_id: 'item-1', amount: 30, status: 'pending' },
        { order_id: 'order-new', order_item_id: 'item-2', amount: 15, status: 'pending' },
      ]);
    });

    it('rechaza pedidos sin items', async () => {
      await expect(service.create({ ...orderInput, items: [] })).rejects.toThrow(
        'al menos un item',
      );
      expect(callsFor('orders', 'insert')).toHaveLength(0);
    });

    it('envía customer_phone recortado y null si viene vacío', async () => {
      enqueue('orders', orderRow({ id: 'order-a' }), null);
      enqueue('order_items', [itemRow()], null);
      enqueue('commissions', null, null);
      enqueue('orders', orderRow({ id: 'order-b' }), null);
      enqueue('order_items', [itemRow()], null);
      enqueue('commissions', null, null);

      await service.create({ ...orderInput, customerPhone: '  +53 5555-1234  ' });
      await service.create({ ...orderInput, customerPhone: '   ' });

      const inserts = callsFor('orders', 'insert').map(
        (c) => c.args[0] as Record<string, unknown>,
      );
      expect(inserts[0]['customer_phone']).toBe('+53 5555-1234');
      expect(inserts[1]['customer_phone']).toBeNull();
    });

    it('guarda los vales llenados en el pedido y descarta los vacíos', async () => {
      enqueue('orders', orderRow({ id: 'order-v' }), null);
      enqueue('order_items', [itemRow()], null);
      enqueue('commissions', null, null);

      await service.create({
        ...orderInput,
        vales: [
          { supplierId: 's1', supplierName: 'Prov', title: 'Recogida', text: ' Hola ' },
          { title: 'Vacío', text: '   ' },
        ],
      });

      const orderInsert = callsFor('orders', 'insert')[0].args[0] as Record<string, unknown>;
      expect(orderInsert['vales']).toEqual([
        { supplierId: 's1', supplierName: 'Prov', title: 'Recogida', text: 'Hola' },
      ]);
    });
  });

  describe('updateItem', () => {
    const enqueueUpdatePath = (over: { currentCommission?: number; settled?: unknown[]; updatedRow?: OrderItemRow; itemRows?: OrderItemRow[] } = {}) => {
      enqueue(
        'order_items',
        { commission_amount: over.currentCommission ?? 30 },
        null,
      );
      enqueue('commissions', over.settled ?? [], null);
      enqueue('order_items', over.updatedRow ?? itemRow(), null);
      enqueue('commissions', null, null);
      enqueue('order_items', over.itemRows ?? [itemRow()], null);
      enqueue('orders', null, null);
    };

    it('actualiza comisión pending filtrando status=pending y recalcula totales', async () => {
      enqueueUpdatePath();

      const result = await service.updateItem('order-1', 'item-1', itemInput({ quantity: 3 }));

      expect(result.id).toBe('item-1');
      const commUpdate = callsFor('commissions', 'update')[0];
      expect(commUpdate.args[0]).toEqual({ amount: 45 }); // 100*3*15%
      const eqCalls = state.calls.filter(
        (c) => c.table === 'commissions' && c.method === 'eq',
      );
      expect(eqCalls).toContainEqual({ table: 'commissions', method: 'eq', args: ['order_item_id', 'item-1'] });
      expect(eqCalls).toContainEqual({ table: 'commissions', method: 'eq', args: ['status', 'pending'] });
    });

    it('rechaza cambios de comisión cuando la comisión del item está settled', async () => {
      enqueueUpdatePath({ settled: [{ id: 'comm-1' }] });

      await expect(
        service.updateItem('order-1', 'item-1', itemInput({ quantity: 5 })),
      ).rejects.toThrow('comisión liquidada');

      expect(callsFor('order_items', 'update')).toHaveLength(0);
      expect(callsFor('commissions', 'update')).toHaveLength(0);
    });

    it('permite editar cuando settled existe pero commission_amount no cambia', async () => {
      enqueueUpdatePath({ settled: [{ id: 'comm-1' }] });

      await service.updateItem('order-1', 'item-1', itemInput()); // mismo monto: 30

      expect(callsFor('order_items', 'update')).toHaveLength(1);
      const commUpdate = callsFor('commissions', 'update')[0];
      const eqCalls = state.calls.filter(
        (c) => c.table === 'commissions' && c.method === 'eq' && c.args[0] === 'status',
      );
      // La verificación previa consulta settled; el update solo toca pending.
      expect(eqCalls).toContainEqual({ table: 'commissions', method: 'eq', args: ['status', 'settled'] });
      expect(eqCalls).toContainEqual({ table: 'commissions', method: 'eq', args: ['status', 'pending'] });
      expect(commUpdate.args[0]).toEqual({ amount: 30 });
    });

    it('lanza error si el item no existe', async () => {
      enqueue('order_items', null, null);

      await expect(service.updateItem('order-1', 'nope', itemInput())).rejects.toThrow(
        'Item no encontrado',
      );
    });
  });

  describe('removeItem', () => {
    it('borra el item con filtro order_id y recalcula totales', async () => {
      enqueue('order_items', null, null); // delete
      enqueue('order_items', [itemRow({ quantity: 1, unit_price: 40, commission_amount: 6 })], null);
      enqueue('orders', null, null); // update totals

      await service.removeItem('order-1', 'item-1');

      const del = callsFor('order_items', 'delete')[0];
      expect(del).toBeDefined();
      const eqCalls = state.calls.filter(
        (c) => c.table === 'order_items' && c.method === 'eq',
      );
      expect(eqCalls).toContainEqual({ table: 'order_items', method: 'eq', args: ['id', 'item-1'] });
      expect(eqCalls).toContainEqual({ table: 'order_items', method: 'eq', args: ['order_id', 'order-1'] });

      const orderUpdate = callsFor('orders', 'update')[0].args[0] as Record<string, unknown>;
      expect(orderUpdate).toEqual({ subtotal: 40, commission_total: 6, total: 40 });
    });
  });
});
