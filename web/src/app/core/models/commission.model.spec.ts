import {
  commissionRoute,
  isCommissionExcluded,
  mapCommissionEntry,
  summarizeCommissions,
  type CommissionEntry,
  type CommissionJoinRow,
} from './commission.model';
import type { OrderRow } from './order.model';

const orderRow = (over: Partial<OrderRow> = {}): OrderRow => ({
  id: 'order-1',
  customer_id: null,
  customer_name: 'Ana',
  channel_id: null,
  status: 'delivered',
  notes: null,
  subtotal: 100,
  commission_total: 15,
  total: 100,
  created_at: '2024-05-01T10:00:00Z',
  updated_at: '2024-05-01T10:00:00Z',
  ...over,
});

const baseRow: CommissionJoinRow = {
  id: 'comm-1',
  order_id: 'order-1',
  order_item_id: 'item-1',
  amount: '15.50',
  status: 'pending',
  settled_at: null,
  created_at: '2024-05-02T12:00:00Z',
};

describe('mapCommissionEntry', () => {
  it('mapea la comisión con embeds objeto (order/order_item)', () => {
    const entry = mapCommissionEntry({
      ...baseRow,
      order: orderRow(),
      item: { product_name: 'Widget' },
    });

    expect(entry).toMatchObject({
      id: 'comm-1',
      orderId: 'order-1',
      orderItemId: 'item-1',
      amount: 15.5,
      status: 'pending',
      productName: 'Widget',
      customerName: 'Ana',
      businessStatus: 'delivered',
      businessCreatedAt: '2024-05-01T10:00:00Z',
      referenceId: 'order-1',
    });
    expect(entry.settledAt).toBeUndefined();
  });

  it('normaliza embeds que llegan como array (PostgREST)', () => {
    const entry = mapCommissionEntry({
      ...baseRow,
      order: [orderRow({ status: 'cancelled' })],
      item: [{ product_name: 'Gadget' }],
    });

    expect(entry.businessStatus).toBe('cancelled');
    expect(entry.productName).toBe('Gadget');
  });

  it('tolera embeds ausentes o nulos', () => {
    const entry = mapCommissionEntry({ ...baseRow, order: null, item: null });

    expect(entry.customerName).toBeUndefined();
    expect(entry.businessStatus).toBeUndefined();
    expect(entry.businessCreatedAt).toBeUndefined();
    expect(entry.productName).toBeUndefined();
    expect(entry.amount).toBe(15.5);
    expect(entry.referenceId).toBe('order-1');
  });

  it('mapea el origen mayorista con wholesale_order y wholesale_item', () => {
    const entry = mapCommissionEntry({
      ...baseRow,
      order_id: null,
      order_item_id: null,
      source: 'wholesale',
      wholesale_order_id: 'wo-1',
      order: null,
      item: null,
      wholesale_order: {
        id: 'wo-1',
        customer_id: null,
        customer_name: 'Carlos',
        customer_phone: null,
        channel_id: null,
        currency: 'USD',
        status: 'delivered',
        notes: null,
        subtotal: 100,
        total: 100,
        created_at: '2024-05-01T10:00:00Z',
        updated_at: '2024-05-01T10:00:00Z',
      },
      wholesale_item: { offer_name: 'Oferta X' },
    });

    expect(entry.source).toBe('wholesale');
    expect(entry.customerName).toBe('Carlos');
    expect(entry.businessStatus).toBe('delivered');
    expect(entry.productName).toBe('Oferta X');
    expect(entry.referenceId).toBe('wo-1');
  });

  it('mapea el origen importación con reservation', () => {
    const entry = mapCommissionEntry({
      ...baseRow,
      order_id: null,
      order_item_id: null,
      source: 'import',
      import_reservation_id: 'ir-1',
      order: null,
      item: null,
      reservation: {
        id: 'ir-1',
        customer_id: 'c-1',
        customer_name: 'Mipyme',
        offer_id: 'off-1',
        offer_name: 'Contenedores 20ft',
        status: 'reserved',
        currency: 'USD',
        containers: 2,
        unit_price: 50000,
        total: 100000,
        reserve_amount: 10000,
        balance_amount: 90000,
        reserve_paid_at: null,
        balance_paid_at: null,
        created_at: '2024-05-01T10:00:00Z',
        updated_at: '2024-05-01T10:00:00Z',
      },
    });

    expect(entry.source).toBe('import');
    expect(entry.customerName).toBe('Mipyme');
    expect(entry.businessStatus).toBe('reserved');
    expect(entry.referenceId).toBe('ir-1');
  });
});

describe('commissionRoute', () => {
  it('enlaza cada origen a su detalle', () => {
    const order = { source: 'order', orderId: 'x' } as CommissionEntry;
    const wholesale = {
      source: 'wholesale',
      wholesaleOrderId: 'y',
    } as CommissionEntry;
    const reservation = {
      source: 'import',
      importReservationId: 'z',
    } as CommissionEntry;
    expect(commissionRoute(order)).toBe('/orders/x');
    expect(commissionRoute(wholesale)).toBe('/wholesale/sales/y');
    expect(commissionRoute(reservation)).toBe('/wholesale/imports/z');
  });
});

describe('isCommissionExcluded', () => {
  it('excluye pedidos/ventas cancelados o devueltos y reservas canceladas', () => {
    expect(
      isCommissionExcluded({ source: 'order', businessStatus: 'cancelled' } as CommissionEntry),
    ).toBe(true);
    expect(
      isCommissionExcluded({ source: 'order', businessStatus: 'returned' } as CommissionEntry),
    ).toBe(true);
    expect(
      isCommissionExcluded({
        source: 'wholesale',
        businessStatus: 'cancelled',
      } as CommissionEntry),
    ).toBe(true);
    expect(
      isCommissionExcluded({
        source: 'wholesale',
        businessStatus: 'returned',
      } as CommissionEntry),
    ).toBe(true);
    expect(
      isCommissionExcluded({
        source: 'import',
        businessStatus: 'cancelled',
      } as CommissionEntry),
    ).toBe(true);
  });

  it('no excluye estados activos ni entradas sin estado de negocio', () => {
    expect(
      isCommissionExcluded({ source: 'order', businessStatus: 'delivered' } as CommissionEntry),
    ).toBe(false);
    expect(
      isCommissionExcluded({ source: 'import', businessStatus: 'delivered' } as CommissionEntry),
    ).toBe(false);
    expect(
      isCommissionExcluded({ source: 'wholesale', businessStatus: 'pending' } as CommissionEntry),
    ).toBe(false);
    expect(isCommissionExcluded({ source: 'order' } as CommissionEntry)).toBe(false);
  });
});

describe('summarizeCommissions', () => {
  const entry = (over: Partial<CommissionEntry>): CommissionEntry =>
    ({
      id: 'c',
      referenceId: 'r',
      amount: 0,
      status: 'pending',
      createdAt: '2024-01-01T00:00:00Z',
      source: 'order',
      currency: 'USD',
      ...over,
    }) as CommissionEntry;

  it('suma pendientes y cobradas separadas por moneda', () => {
    const summary = summarizeCommissions([
      entry({ amount: 10, status: 'pending', currency: 'USD' }),
      entry({ amount: 20.5, status: 'settled', currency: 'USD' }),
      entry({ amount: 3000, status: 'pending', currency: 'CUP' }),
      entry({ amount: 4000, status: 'settled', currency: 'CUP' }),
      entry({ amount: 5, status: 'settled', currency: 'CUP' }),
    ]);

    expect(summary).toEqual({
      USD: { pending: 10, settled: 20.5 },
      CUP: { pending: 3000, settled: 4005 },
    });
  });

  it('devuelve ceros para monedas sin comisiones y redondea a 2 decimales', () => {
    const summary = summarizeCommissions([
      entry({ amount: 0.1, status: 'pending', currency: 'USD' }),
      entry({ amount: 0.2, status: 'pending', currency: 'USD' }),
    ]);
    expect(summary.USD.pending).toBe(0.3);
    expect(summary.USD.settled).toBe(0);
    expect(summary.CUP.pending).toBe(0);
    expect(summary.CUP.settled).toBe(0);
  });

  it('lista vacía devuelve ceros en ambas monedas', () => {
    expect(summarizeCommissions([])).toEqual({
      USD: { pending: 0, settled: 0 },
      CUP: { pending: 0, settled: 0 },
    });
  });
});
