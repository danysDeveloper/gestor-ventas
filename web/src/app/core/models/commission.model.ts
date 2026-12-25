import {
  mapCommission,
  type Commission,
  type CommissionRow,
  type CommissionStatus,
  type OrderRow,
  type OrderStatus,
} from './order.model';

/**
 * Modelo de comisiones: tipos base (Commission/CommissionRow/mapCommission)
 * viven en `order.model.ts` junto al resto del dominio de pedidos; aquí se
 * re-exportan y se añade la vista "lista" que joinea orders/order_items.
 */
export { mapCommission } from './order.model';
export type { Commission, CommissionStatus } from './order.model';

/** Estados de pedido cuyas comisiones se excluyen de listados y sumas. */
export const EXCLUDED_ORDER_STATUSES: readonly OrderStatus[] = [
  'cancelled',
  'returned',
];

export const COMMISSION_STATUS_LABELS: Record<CommissionStatus, string> = {
  pending: 'Pendiente',
  settled: 'Cobrada',
};

/**
 * Comisión con los datos del pedido e ítem necesarios para la tabla de
 * liquidación. Los embeds de PostgREST pueden llegar como objeto o array
 * (muchos-a-uno debería ser objeto, pero se normaliza por seguridad).
 */
export interface CommissionEntry extends Commission {
  /** Snapshot del nombre del producto/ítem (order_items.product_name). */
  productName?: string;
  orderCustomerName?: string;
  orderStatus?: OrderStatus;
  orderCreatedAt?: string;
}

export interface CommissionJoinRow extends CommissionRow {
  order?: OrderRow | OrderRow[] | null;
  item?: { product_name: string | null } | { product_name: string | null }[] | null;
}

const first = <T>(value: T | T[] | null | undefined): T | undefined =>
  Array.isArray(value) ? value[0] : (value ?? undefined);

/** Mapeo puro de la fila joineada → CommissionEntry. */
export function mapCommissionEntry(row: CommissionJoinRow): CommissionEntry {
  const order = first(row.order);
  const item = first(row.item);
  return {
    ...mapCommission(row),
    productName: item?.product_name ?? undefined,
    orderCustomerName: order?.customer_name ?? undefined,
    orderStatus: order?.status ?? undefined,
    orderCreatedAt: order?.created_at ?? undefined,
  };
}
