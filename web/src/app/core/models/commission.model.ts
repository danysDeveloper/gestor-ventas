import {
  mapCommission,
  type Commission,
  type CommissionRow,
  type CommissionSource,
  type CommissionStatus,
  type OrderRow,
  type OrderStatus,
} from './order.model';
import type { ImportReservationRow, WholesaleOrderRow } from './wholesale.model';
import { roundMoney } from '../commission';
import type { Currency } from '../money';
import type { ImportReservationStatus } from './wholesale.model';

/**
 * Modelo de comisiones: tipos base (Commission/CommissionRow/mapCommission)
 * viven en `order.model.ts` junto al resto del dominio de pedidos; aquí se
 * re-exportan y se añade la vista "lista" multi-origen que joinea
 * orders / wholesale_orders / import_reservations.
 */
export { mapCommission } from './order.model';
export type {
  Commission,
  CommissionSource,
  CommissionStatus,
} from './order.model';

/** Estados de pedido cuyas comisiones se excluyen de listados y sumas. */
export const EXCLUDED_ORDER_STATUSES: readonly OrderStatus[] = [
  'cancelled',
  'returned',
];

/**
 * Estado del negocio al que pertenece la comisión: pedido/venta mayorista
 * (OrderStatus) o reserva de importación (ImportReservationStatus).
 */
export type CommissionBusinessStatus = OrderStatus | ImportReservationStatus;

export const COMMISSION_STATUS_LABELS: Record<CommissionStatus, string> = {
  pending: 'Pendiente',
  settled: 'Cobrada',
};

/** Etiquetas de origen para la pantalla de Comisiones. */
export const COMMISSION_SOURCE_LABELS: Record<CommissionSource, string> = {
  order: 'Pedido',
  wholesale: 'Mayorista',
  import: 'Importación',
};

/**
 * Comisión con los datos del negocio de origen necesarios para la tabla de
 * liquidación. Los embeds de PostgREST pueden llegar como objeto o array
 * (muchos-a-uno debería ser objeto, pero se normaliza por seguridad).
 */
export interface CommissionEntry extends Commission {
  /** Snapshot del producto/ítem (order_items.product_name) u oferta mayorista. */
  productName?: string;
  /** Cliente del pedido/venta/reserva de origen. */
  customerName?: string;
  /** Estado del negocio de origen (pedido, venta mayorista o reserva). */
  businessStatus?: CommissionBusinessStatus;
  /** created_at del negocio de origen. */
  businessCreatedAt?: string;
  /** Id del negocio de origen (pedido, venta o reserva) para enlazar. */
  referenceId: string;
}

export interface CommissionJoinRow extends CommissionRow {
  order?: OrderRow | OrderRow[] | null;
  wholesale_order?: WholesaleOrderRow | WholesaleOrderRow[] | null;
  reservation?: ImportReservationRow | ImportReservationRow[] | null;
  item?: { product_name: string | null } | { product_name: string | null }[] | null;
  wholesale_item?: { offer_name: string | null } | { offer_name: string | null }[] | null;
}

const first = <T>(value: T | T[] | null | undefined): T | undefined =>
  Array.isArray(value) ? value[0] : (value ?? undefined);

/** Mapeo puro de la fila joineada → CommissionEntry. */
export function mapCommissionEntry(row: CommissionJoinRow): CommissionEntry {
  const order = first(row.order);
  const wholesaleOrder = first(row.wholesale_order);
  const reservation = first(row.reservation);
  const item = first(row.item);
  const wholesaleItem = first(row.wholesale_item);
  const commission = mapCommission(row);
  // Cliente y estado del negocio según el origen disponible.
  const business = order ?? wholesaleOrder ?? reservation;
  return {
    ...commission,
    productName: item?.product_name ?? wholesaleItem?.offer_name ?? undefined,
    customerName: business?.customer_name ?? undefined,
    businessStatus: (business?.status ?? undefined) as CommissionBusinessStatus | undefined,
    businessCreatedAt: business?.created_at ?? undefined,
    referenceId:
      commission.orderId ??
      commission.wholesaleOrderId ??
      commission.importReservationId ??
      commission.id,
  };
}

/** Ruta del detalle del negocio de origen, según `source`. */
export function commissionRoute(entry: CommissionEntry): string {
  switch (entry.source) {
    case 'wholesale':
      return `/wholesale/sales/${entry.wholesaleOrderId ?? entry.referenceId}`;
    case 'import':
      return `/wholesale/imports/${entry.importReservationId ?? entry.referenceId}`;
    default:
      return `/orders/${entry.orderId ?? entry.referenceId}`;
  }
}

/**
 * true si la comisión pertenece a un negocio cancelado/devuelto y debe
 * excluirse de listados y sumas (pedidos/ventas cancelled|returned y
 * reservas cancelled). Sin estado conocido no se excluye.
 */
export function isCommissionExcluded(entry: CommissionEntry): boolean {
  switch (entry.source) {
    case 'import':
      return entry.businessStatus === 'cancelled';
    default:
      return (
        entry.businessStatus === 'cancelled' || entry.businessStatus === 'returned'
      );
  }
}

export interface CommissionTotals {
  pending: number;
  settled: number;
}

export type CommissionSummary = Record<Currency, CommissionTotals>;

/**
 * Suma montos por moneda y estado de liquidación. Nunca mezcla USD con CUP.
 * Redondea cada total a 2 decimales.
 */
export function summarizeCommissions(entries: CommissionEntry[]): CommissionSummary {
  const summary: CommissionSummary = {
    USD: { pending: 0, settled: 0 },
    CUP: { pending: 0, settled: 0 },
  };
  for (const entry of entries) {
    const totals = summary[entry.currency];
    if (entry.status === 'settled') totals.settled += entry.amount;
    else totals.pending += entry.amount;
  }
  for (const currency of Object.keys(summary) as Currency[]) {
    summary[currency] = {
      pending: roundMoney(summary[currency].pending),
      settled: roundMoney(summary[currency].settled),
    };
  }
  return summary;
}
