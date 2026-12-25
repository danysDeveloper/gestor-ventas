import { describe, expect, it } from 'vitest';
import {
  computeOrderTotals,
  mapOrder,
  mapOrderItem,
  type OrderItem,
  type OrderItemRow,
  type OrderRow,
} from './order.model';

const orderRow: OrderRow = {
  id: 'o1',
  customer_id: 'c1',
  customer_name: 'Ana',
  channel_id: null,
  status: 'pending',
  notes: null,
  subtotal: '100.00',
  commission_total: '15.00',
  total: '100.00',
  created_at: '2025-01-01T00:00:00Z',
  updated_at: '2025-01-02T00:00:00Z',
};

describe('mapOrder', () => {
  it('mapea snake_case → camelCase y convierte números', () => {
    const o = mapOrder(orderRow);
    expect(o.id).toBe('o1');
    expect(o.customerId).toBe('c1');
    expect(o.customerName).toBe('Ana');
    expect(o.channelId).toBeUndefined();
    expect(o.notes).toBeUndefined();
    expect(o.subtotal).toBe(100);
    expect(o.commissionTotal).toBe(15);
    expect(o.total).toBe(100);
    expect(o.status).toBe('pending');
  });
});

describe('mapOrderItem', () => {
  it('conserva el snapshot aunque el producto ya no exista', () => {
    // Review focus: producto borrado después del pedido → product_id null,
    // pero product_name/unit_price/commission_amount permanecen.
    const row: OrderItemRow = {
      id: 'i1',
      order_id: 'o1',
      product_id: null,
      product_name: 'Producto eliminado',
      unit_price: '33.33',
      quantity: 2,
      commission_amount: '10.00',
      created_at: '2025-01-01T00:00:00Z',
    };
    const item = mapOrderItem(row);
    expect(item.productId).toBeUndefined();
    expect(item.productName).toBe('Producto eliminado');
    expect(item.unitPrice).toBe(33.33);
    expect(item.commissionAmount).toBe(10);
  });
});

describe('computeOrderTotals', () => {
  const item = (
    unitPrice: number,
    quantity: number,
    commissionAmount: number,
  ): Pick<OrderItem, 'unitPrice' | 'quantity' | 'commissionAmount'> => ({
    unitPrice,
    quantity,
    commissionAmount,
  });

  it('suma subtotales y comisiones; total = subtotal', () => {
    const t = computeOrderTotals([item(50, 2, 15), item(33.33, 1, 3.33)]);
    expect(t.subtotal).toBe(133.33);
    expect(t.commissionTotal).toBe(18.33);
    expect(t.total).toBe(133.33);
  });

  it('lista vacía da totales en 0', () => {
    expect(computeOrderTotals([])).toEqual({
      subtotal: 0,
      commissionTotal: 0,
      total: 0,
    });
  });

  it('redondea a 2 decimales acumulando varias líneas', () => {
    const t = computeOrderTotals([item(0.1, 3, 0.01), item(0.2, 3, 0.02)]);
    expect(t.subtotal).toBe(0.9);
    expect(t.commissionTotal).toBe(0.03);
  });
});
