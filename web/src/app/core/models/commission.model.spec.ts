import { mapCommissionEntry, type CommissionJoinRow } from './commission.model';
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
      orderCustomerName: 'Ana',
      orderStatus: 'delivered',
      orderCreatedAt: '2024-05-01T10:00:00Z',
    });
    expect(entry.settledAt).toBeUndefined();
  });

  it('normaliza embeds que llegan como array (PostgREST)', () => {
    const entry = mapCommissionEntry({
      ...baseRow,
      order: [orderRow({ status: 'cancelled' })],
      item: [{ product_name: 'Gadget' }],
    });

    expect(entry.orderStatus).toBe('cancelled');
    expect(entry.productName).toBe('Gadget');
  });

  it('tolera embeds ausentes o nulos', () => {
    const entry = mapCommissionEntry({ ...baseRow, order: null, item: null });

    expect(entry.orderCustomerName).toBeUndefined();
    expect(entry.orderStatus).toBeUndefined();
    expect(entry.orderCreatedAt).toBeUndefined();
    expect(entry.productName).toBeUndefined();
    expect(entry.amount).toBe(15.5);
  });
});
