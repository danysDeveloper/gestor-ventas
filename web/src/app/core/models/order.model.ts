import type { CommissionType } from './product.model';
import type { Currency } from '../money';
import { roundMoney } from '../commission';
import { normalizeOrderVales, type OrderVale } from '../vale';

/**
 * Modelo de pedido, items y comisiones + mapeo puro snake_case ↔ camelCase.
 * Los pedidos nunca se borran: se cancelan (orders no tiene deleted_at).
 */

export type OrderStatus =
  | 'pending'
  | 'sent_to_supplier'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'returned';

export type CommissionStatus = 'pending' | 'settled';

/** Origen de una fila de `commissions` (pedido, venta mayorista, importación). */
export type CommissionSource = 'order' | 'wholesale' | 'import';

export interface Order {
  id: string;
  customerId?: string;
  /** Snapshot del nombre del cliente: sobrevive a su borrado. */
  customerName: string;
  /** Teléfono opcional del cliente de nombre libre (comprobación de estafadores). */
  customerPhone?: string;
  channelId?: string;
  status: OrderStatus;
  notes?: string;
  /** Vales llenados al crear el pedido (columna añadida en `0008_order_vales.sql`). */
  vales: OrderVale[];
  subtotal: number;
  commissionTotal: number;
  /** Lo que paga el cliente. La comisión es nuestra parte, no se suma. */
  total: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrderWithItems extends Order {
  items: OrderItem[];
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId?: string;
  /** Snapshot: sobrevive a cambios/borrado del producto. */
  productName: string;
  unitPrice: number;
  quantity: number;
  commissionAmount: number;
  createdAt: string;
}

/**
 * Item tal como llega del formulario. `commissionType`/`commissionValue`
 * vienen del producto y se usan para calcular `commissionAmount`; la tabla
 * `order_items` solo persiste el monto resultante.
 */
export interface OrderItemInput {
  productId?: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  commissionType: CommissionType;
  commissionValue: number;
}

/** Payload de creación de pedido (estado inicial siempre `pending`). */
export interface OrderInput {
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  channelId?: string;
  notes?: string;
  items: OrderItemInput[];
  /** Vales llenados en el formulario para guardarlos en el pedido. */
  vales?: OrderVale[];
}

/** Fila cruda de `orders` (snake_case, nullables de Postgres). */
export interface OrderRow {
  id: string;
  customer_id: string | null;
  customer_name: string;
  /** Columna añadida en `0005_scammers.sql`; ausente hasta aplicar la migración. */
  customer_phone?: string | null;
  channel_id: string | null;
  status: OrderStatus;
  notes: string | null;
  /** Columna añadida en `0008_order_vales.sql`; ausente hasta aplicar la migración. */
  vales?: unknown;
  subtotal: number | string;
  commission_total: number | string;
  total: number | string;
  created_at: string;
  updated_at: string;
}

export interface OrderItemRow {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  unit_price: number | string;
  quantity: number;
  commission_amount: number | string;
  created_at: string;
}

export interface CommissionRow {
  id: string;
  /** Nullable desde `0004_wholesale.sql` (comisiones multi-origen). */
  order_id: string | null;
  order_item_id: string | null;
  amount: number | string;
  status: CommissionStatus;
  settled_at: string | null;
  created_at: string;
  wholesale_order_id?: string | null;
  wholesale_order_item_id?: string | null;
  import_reservation_id?: string | null;
  source?: CommissionSource | string | null;
  currency?: string | null;
}

export interface Commission {
  id: string;
  /** Referencia según `source`: pedido, venta mayorista o reserva de importación. */
  orderId?: string;
  orderItemId?: string;
  wholesaleOrderId?: string;
  wholesaleOrderItemId?: string;
  importReservationId?: string;
  source: CommissionSource;
  /** Moneda de la comisión; nunca se convierte. */
  currency: Currency;
  amount: number;
  status: CommissionStatus;
  settledAt?: string;
  createdAt: string;
}

/** Payload de escritura hacia `orders` (todos opcionales). */
export type OrderWriteRow = {
  [K in keyof OrderRow as K extends 'id' | 'created_at' | 'updated_at' ? never : K]?:
    | OrderRow[K]
    | undefined;
};

export type OrderItemWriteRow = {
  [K in keyof OrderItemRow as K extends 'id' | 'created_at' ? never : K]?:
    | OrderItemRow[K]
    | undefined;
};

const EMPTY_TO_UNDEFINED = (v: string | null): string | undefined =>
  v === null || v === '' ? undefined : v;

export function mapOrder(row: OrderRow): Order {
  return {
    id: row.id,
    customerId: EMPTY_TO_UNDEFINED(row.customer_id),
    customerName: row.customer_name,
    customerPhone: EMPTY_TO_UNDEFINED(row.customer_phone ?? null),
    channelId: EMPTY_TO_UNDEFINED(row.channel_id),
    status: row.status,
    notes: EMPTY_TO_UNDEFINED(row.notes),
    vales: normalizeOrderVales(row.vales),
    subtotal: Number(row.subtotal),
    commissionTotal: Number(row.commission_total),
    total: Number(row.total),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapOrderItem(row: OrderItemRow): OrderItem {
  return {
    id: row.id,
    orderId: row.order_id,
    productId: EMPTY_TO_UNDEFINED(row.product_id),
    productName: row.product_name,
    unitPrice: Number(row.unit_price),
    quantity: row.quantity,
    commissionAmount: Number(row.commission_amount),
    createdAt: row.created_at,
  };
}

export function mapCommission(row: CommissionRow): Commission {
  const source = row.source === 'wholesale' || row.source === 'import' ? row.source : 'order';
  return {
    id: row.id,
    orderId: EMPTY_TO_UNDEFINED(row.order_id),
    orderItemId: EMPTY_TO_UNDEFINED(row.order_item_id),
    wholesaleOrderId: EMPTY_TO_UNDEFINED(row.wholesale_order_id ?? null),
    wholesaleOrderItemId: EMPTY_TO_UNDEFINED(row.wholesale_order_item_id ?? null),
    importReservationId: EMPTY_TO_UNDEFINED(row.import_reservation_id ?? null),
    source,
    currency: row.currency === 'CUP' ? 'CUP' : 'USD',
    amount: Number(row.amount),
    status: row.status,
    settledAt: EMPTY_TO_UNDEFINED(row.settled_at),
    createdAt: row.created_at,
  };
}

export interface OrderTotals {
  subtotal: number;
  commissionTotal: number;
  /** total = subtotal: el cliente paga el precio público; la comisión es
   *  nuestra parte del acuerdo con el proveedor, no se suma al cobro. */
  total: number;
}

/** Totales de un pedido a partir de sus items (función pura). */
export function computeOrderTotals(
  items: Pick<OrderItem, 'unitPrice' | 'quantity' | 'commissionAmount'>[],
): OrderTotals {
  const subtotal = roundMoney(
    items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0),
  );
  const commissionTotal = roundMoney(
    items.reduce((sum, i) => sum + i.commissionAmount, 0),
  );
  return { subtotal, commissionTotal, total: subtotal };
}
