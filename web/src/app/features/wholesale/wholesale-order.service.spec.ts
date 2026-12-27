import { vi } from 'vitest';
import { WholesaleOrderService } from './wholesale-order.service';
import { WholesaleOfferService } from './wholesale-offer.service';
import { supabase } from '../../core/supabase.client';
import type {
  WholesaleOrderInput,
  WholesaleOrderRow,
  WholesaleOrderItemRow,
  WholesaleOrder,
  WholesaleOrderItem,
} from '../../core/models/wholesale.model';
import type { WholesaleOffer } from '../../core/models/wholesale.model';
import type { OrderStatus } from '../../core/models/order.model';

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
      is: rec('is'),
      in: rec('in'),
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

// ─── Fixtures ──────────────────────────────────────────────────────────

const offerNormal = (): WholesaleOffer => ({
  id: 'off-1',
  supplierId: 'sup-1',
  supplierName: 'Soda Cuba',
  kind: 'normal',
  name: 'P1',
  description: undefined,
  images: [],
  notes: undefined,
  status: 'active',
  packageUnit: 'cajas',
  unitsPerPackage: 24,
  baseUnit: 'unidades',
  priceTiers: [{ id: 'pt-1', offerId: 'off-1', minQuantity: 50, priceUsd: 0.8, priceCup: 200 }],
  commissionTiers: [],
  commissionType: 'percent',
  commissionPercent: 5,
  createdAt: '2026-12-26T00:00:00Z',
  updatedAt: '2026-12-26T00:00:00Z',
  deletedAt: undefined,
});

const offerFixedMin = (): WholesaleOffer => ({
  id: 'off-2',
  supplierId: 'sup-2',
  supplierName: 'Agua Cayman',
  kind: 'normal',
  name: 'C2',
  description: undefined,
  images: [],
  notes: undefined,
  status: 'active',
  packageUnit: 'cajas',
  unitsPerPackage: 24,
  baseUnit: 'unidades',
  priceTiers: [
    { id: 'pt-2', offerId: 'off-2', minQuantity: 30, maxQuantity: 100, priceUsd: 0.5, priceCup: 125 },
    { id: 'pt-3', offerId: 'off-2', minQuantity: 101, priceUsd: 0.5, priceCup: 125 },
  ],
  commissionTiers: [
    { id: 'ct-2', offerId: 'off-2', minQuantity: 30, maxQuantity: 99, blockSize: 50, amount: 5000 },
    { id: 'ct-3', offerId: 'off-2', minQuantity: 100, blockSize: 200, amount: 20000 },
  ],
  commissionType: 'fixed_min_purchase',
  commissionCurrency: 'CUP',
  createdAt: '2026-12-26T00:00:00Z',
  updatedAt: '2026-12-26T00:00:00Z',
  deletedAt: undefined,
});

const orderRow = (over: Partial<WholesaleOrderRow> = {}): WholesaleOrderRow => ({
  id: 'wo-1',
  customer_id: null,
  customer_name: 'Cliente Libre',
  customer_phone: null,
  channel_id: null,
  currency: 'USD',
  status: 'pending',
  notes: null,
  subtotal: 0,
  total: 0,
  created_at: '2026-12-26T00:00:00Z',
  updated_at: '2026-12-26T00:00:00Z',
  ...over,
});

const itemRow = (over: Partial<WholesaleOrderItemRow> = {}): WholesaleOrderItemRow => ({
  id: 'wi-1',
  wholesale_order_id: 'wo-1',
  offer_id: 'off-1',
  offer_name: 'P1',
  supplier_id: 'sup-1',
  supplier_name: 'Soda Cuba',
  package_unit: 'cajas',
  units_per_package: 24,
  base_unit: 'unidades',
  quantity_packages: 50,
  unit_base_price: 0.8,
  subtotal: 960,
  commission_amount: 48,
  commission_currency: 'USD',
  created_at: '2026-12-26T00:00:00Z',
  ...over,
});

// ─── Tests ──────────────────────────────────────────────────────────────

describe('WholesaleOrderService', () => {
  let service: WholesaleOrderService;
  let offers: WholesaleOffer[];

  const input = (): WholesaleOrderInput => ({
    customerName: 'Cliente Libre',
    customerPhone: '  555-1234  ',
    currency: 'USD',
    items: [
      { offerId: 'off-1', quantityPackages: 50 },
      { offerId: 'off-2', quantityPackages: 60 },
    ],
  });

  beforeEach(() => {
    state.queues.clear();
    state.calls.length = 0;
    vi.spyOn(supabase, 'from').mockImplementation(
      (table: string) => mocks.createBuilder(table) as never,
    );
    offers = [offerNormal(), offerFixedMin()];
    vi.spyOn(WholesaleOfferService.prototype, 'get').mockImplementation(
      async (id: string) => offers.find((o) => o.id === id) ?? null,
    );
    service = new WholesaleOrderService(new WholesaleOfferService());
  });

  afterEach(() => vi.restoreAllMocks());

  it('crea la venta con 2 ofertas de proveedores distintos y comisiones en monedas distintas', async () => {
    enqueue('wholesale_orders', orderRow({ subtotal: 1680, total: 1680, customer_phone: '555-1234' }), null); // single()
    enqueue('wholesale_order_items', [itemRow(), itemRow({ id: 'wi-2', offer_id: 'off-2', offer_name: 'C2', supplier_id: 'sup-2', supplier_name: 'Agua Cayman', quantity_packages: 60, unit_base_price: 0.5, subtotal: 720, commission_amount: 5000, commission_currency: 'CUP' })], null);
    enqueue('commissions', [], null);

    const result = await service.create(input());

    // Orden: subtotal = total = 960 + 720 = 1680; customer_phone se recorta.
    expect(callsFor('wholesale_orders', 'insert')[0].args[0]).toEqual({
      customer_id: null,
      customer_name: 'Cliente Libre',
      customer_phone: '555-1234',
      channel_id: null,
      currency: 'USD',
      status: 'pending',
      notes: null,
      subtotal: 1680,
      total: 1680,
    });
    expect(result.subtotal).toBe(1680);
    expect(result.total).toBe(1680);
    expect(result.customerPhone).toBe('555-1234');
    // Items con snapshots de la oferta.
    const itemInserts = callsFor('wholesale_order_items', 'insert')[0].args[0] as unknown[];
    expect(itemInserts).toEqual([
      {
        wholesale_order_id: 'wo-1',
        offer_id: 'off-1',
        offer_name: 'P1',
        supplier_id: 'sup-1',
        supplier_name: 'Soda Cuba',
        package_unit: 'cajas',
        units_per_package: 24,
        base_unit: 'unidades',
        quantity_packages: 50,
        unit_base_price: 0.8,
        subtotal: 960,
        commission_amount: 48,
        commission_currency: 'USD',
      },
      {
        wholesale_order_id: 'wo-1',
        offer_id: 'off-2',
        offer_name: 'C2',
        supplier_id: 'sup-2',
        supplier_name: 'Agua Cayman',
        package_unit: 'cajas',
        units_per_package: 24,
        base_unit: 'unidades',
        quantity_packages: 60,
        unit_base_price: 0.5,
        subtotal: 720,
        commission_amount: 5000,
        commission_currency: 'CUP',
      },
    ]);
    // Comisiones por ítem, origen 'wholesale', una por moneda distinta.
    const commInserts = callsFor('commissions', 'insert')[0].args[0] as unknown[];
    expect(commInserts).toEqual([
      { source: 'wholesale', wholesale_order_id: 'wo-1', wholesale_order_item_id: 'wi-1', amount: 48, currency: 'USD', status: 'pending' },
      { source: 'wholesale', wholesale_order_id: 'wo-1', wholesale_order_item_id: 'wi-2', amount: 5000, currency: 'CUP', status: 'pending' },
    ]);
  });

  it('lanza si los ítems están vacíos', async () => {
    await expect(service.create({ ...input(), items: [] })).rejects.toThrow(
      'La venta debe tener al menos un item',
    );
    expect(callsFor('wholesale_orders', 'insert')).toHaveLength(0);
  });

  it('lanza si la oferta está pausada y no inserta', async () => {
    offers[0] = { ...offers[0], status: 'paused' };
    await expect(service.create(input())).rejects.toThrow('La oferta no está activa');
    expect(callsFor('wholesale_orders', 'insert')).toHaveLength(0);
  });

  it('lanza si la oferta es de importación', async () => {
    offers[0] = { ...offers[0], kind: 'import', commissionType: 'fixed_per_container', commissionFixedAmount: 100, commissionCurrency: 'USD', containerPriceUsd: 50, packageUnit: undefined, unitsPerPackage: undefined, baseUnit: undefined, priceTiers: [], commissionTiers: [] };
    await expect(service.create(input())).rejects.toThrow('La oferta no es de tipo normal');
    expect(callsFor('wholesale_orders', 'insert')).toHaveLength(0);
  });

  it('lanza si la cantidad está por debajo del mínimo de compra', async () => {
    await expect(
      service.create({ ...input(), items: [{ offerId: 'off-1', quantityPackages: 10 }] }),
    ).rejects.toThrow('La cantidad mínima de compra es 50 cajas');
    expect(callsFor('wholesale_orders', 'insert')).toHaveLength(0);
  });

  it('updateStatus inválido lanza', async () => {
    enqueue('wholesale_orders', orderRow({ status: 'delivered' }), null); // get → maybeSingle
    enqueue('wholesale_order_items', [], null); // get items
    await expect(service.updateStatus('wo-1', 'pending' as OrderStatus)).rejects.toThrow(
      'Transición inválida: delivered → pending',
    );
  });

  it('updateStatus válido actualiza', async () => {
    enqueue('wholesale_orders', orderRow(), null); // get → maybeSingle
    enqueue('wholesale_order_items', [], null); // get items
    enqueue('wholesale_orders', orderRow({ status: 'sent_to_supplier' }), null); // update single

    const result = await service.updateStatus('wo-1', 'sent_to_supplier');

    expect(result.status).toBe('sent_to_supplier');
    const update = callsFor('wholesale_orders', 'update')[0];
    expect(update.args[0]).toEqual({ status: 'sent_to_supplier' });
  });
});
