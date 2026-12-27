/**
 * Modelo de ofertas mayoristas + mapeo puro snake_case ↔ camelCase.
 *
 * Las ofertas tienen dos tipos: `normal` (empaques con escalones de precio
 * por unidad base) e `import` (precio por contenedor). Los escalones viven
 * en tablas hijas (`wholesale_price_tiers` / `wholesale_commission_tiers`).
 * Soft delete vía `deleted_at`.
 */
import type { Currency } from '../money';
import type { OrderStatus } from './order.model';

export type WholesaleOfferKind = 'normal' | 'import';
export type WholesaleOfferStatus = 'active' | 'paused';
export type WholesaleCommissionType =
  | 'percent'
  | 'per_unit'
  | 'fixed_min_purchase'
  | 'fixed_per_container';
/** Base de la comisión `per_unit`: por artículo (unidad base) o por empaque. */
export type CommissionUnitBasis = 'article' | 'package';

/** Máximo de imágenes por oferta (bucket privado `product-images`). */
export const MAX_OFFER_IMAGES = 6;

export const WHOLESALE_OFFER_KIND_LABELS: Record<WholesaleOfferKind, string> = {
  normal: 'Normal',
  import: 'Importación',
};

export const WHOLESALE_OFFER_STATUS_LABELS: Record<WholesaleOfferStatus, string> = {
  active: 'Activa',
  paused: 'Pausada',
};

export const WHOLESALE_COMMISSION_TYPE_LABELS: Record<WholesaleCommissionType, string> = {
  percent: '% del subtotal',
  per_unit: 'Fija por unidad/empaque',
  fixed_min_purchase: 'Fija por compra mínima (bloques)',
  fixed_per_container: 'Fija por contenedor',
};

export const COMMISSION_UNIT_BASIS_LABELS: Record<CommissionUnitBasis, string> = {
  article: 'Por artículo (unidad base)',
  package: 'Por empaque',
};

/** Escalón de precio por unidad base en USD y/o CUP (nunca se convierten). */
export interface PriceTier {
  id: string;
  offerId: string;
  /** Cantidad de empaques desde la que aplica (inclusivo). */
  minQuantity: number;
  /** Límite superior inclusivo; undefined = escalón abierto (último). */
  maxQuantity?: number;
  priceUsd?: number;
  priceCup?: number;
}

/** Escalón de comisión `fixed_min_purchase`: monto por bloque completo. */
export interface CommissionTier {
  id: string;
  offerId: string;
  minQuantity: number;
  maxQuantity?: number;
  blockSize: number;
  amount: number;
}

/** Escalón de precio tal como llega del formulario (sin id ni offerId). */
export interface PriceTierInput {
  minQuantity: number;
  maxQuantity?: number;
  priceUsd?: number;
  priceCup?: number;
}

/** Escalón de comisión tal como llega del formulario. */
export interface CommissionTierInput {
  minQuantity: number;
  maxQuantity?: number;
  blockSize: number;
  amount: number;
}

export interface WholesaleOffer {
  id: string;
  supplierId: string;
  /** Nombre del proveedor en el momento de la consulta (embed). */
  supplierName?: string;
  kind: WholesaleOfferKind;
  name: string;
  description?: string;
  images: string[];
  notes?: string;
  status: WholesaleOfferStatus;
  // Solo ofertas normales:
  packageUnit?: string;
  unitsPerPackage?: number;
  baseUnit?: string;
  priceTiers: PriceTier[];
  commissionTiers: CommissionTier[];
  // Solo ofertas de importación:
  containerPriceUsd?: number;
  containerPriceCup?: number;
  // Configuración de comisión:
  commissionType: WholesaleCommissionType;
  commissionPercent?: number;
  commissionUnitBasis?: CommissionUnitBasis;
  commissionFixedAmount?: number;
  commissionCurrency?: Currency;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Datos editables de una oferta (sin id ni timestamps; imágenes van aparte). */
export interface WholesaleOfferInput {
  supplierId: string;
  kind: WholesaleOfferKind;
  name: string;
  description?: string;
  notes?: string;
  status: WholesaleOfferStatus;
  packageUnit?: string;
  unitsPerPackage?: number;
  baseUnit?: string;
  priceTiers?: PriceTierInput[];
  commissionTiers?: CommissionTierInput[];
  containerPriceUsd?: number;
  containerPriceCup?: number;
  commissionType: WholesaleCommissionType;
  commissionPercent?: number;
  commissionUnitBasis?: CommissionUnitBasis;
  commissionFixedAmount?: number;
  commissionCurrency?: Currency;
}

/**
 * Resultado del diálogo de oferta: el input validado, archivos nuevos a
 * subir y paths de imágenes existentes que el usuario quitó.
 */
export interface WholesaleOfferFormResult {
  input: WholesaleOfferInput;
  newFiles: File[];
  removedImagePaths: string[];
}

/** Fila cruda de `wholesale_offers` (snake_case, nullables de Postgres). */
export interface WholesaleOfferRow {
  id: string;
  supplier_id: string;
  kind: string;
  name: string;
  description: string | null;
  images: string[] | null;
  notes: string | null;
  status: string;
  package_unit: string | null;
  units_per_package: number | null;
  base_unit: string | null;
  container_price_usd: number | string | null;
  container_price_cup: number | string | null;
  commission_type: string;
  commission_percent: number | string | null;
  commission_unit_basis: string | null;
  commission_fixed_amount: number | string | null;
  commission_currency: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  supplier?: { name: string | null } | { name: string | null }[] | null;
}

/**
 * Payload de escritura hacia `wholesale_offers`. Excluye `images`: esa
 * columna la gestionan `uploadImages`/`removeImages` para no borrar las
 * imágenes existentes al actualizar la oferta.
 */
export type WholesaleOfferWriteRow = Omit<
  WholesaleOfferRow,
  'id' | 'created_at' | 'updated_at' | 'deleted_at' | 'images' | 'supplier'
>;

export interface WholesalePriceTierRow {
  id: string;
  offer_id: string;
  min_quantity: number;
  max_quantity: number | null;
  price_usd: number | string | null;
  price_cup: number | string | null;
  created_at: string;
}

export type WholesalePriceTierWriteRow = Omit<WholesalePriceTierRow, 'id' | 'created_at'>;

export interface WholesaleCommissionTierRow {
  id: string;
  offer_id: string;
  min_quantity: number;
  max_quantity: number | null;
  block_size: number;
  amount: number | string;
  created_at: string;
}

export type WholesaleCommissionTierWriteRow = Omit<
  WholesaleCommissionTierRow,
  'id' | 'created_at'
>;

const EMPTY_TO_UNDEFINED = (v: string | null): string | undefined =>
  v === null || v === '' ? undefined : v;

const NULLABLE_NUMBER = (v: number | string | null | undefined): number | undefined =>
  v === null || v === undefined ? undefined : Number(v);

const first = <T>(value: T | T[] | null | undefined): T | undefined =>
  Array.isArray(value) ? value[0] : (value ?? undefined);

export function mapPriceTier(row: WholesalePriceTierRow): PriceTier {
  return {
    id: row.id,
    offerId: row.offer_id,
    minQuantity: row.min_quantity,
    maxQuantity: row.max_quantity ?? undefined,
    priceUsd: NULLABLE_NUMBER(row.price_usd),
    priceCup: NULLABLE_NUMBER(row.price_cup),
  };
}

export function mapCommissionTier(row: WholesaleCommissionTierRow): CommissionTier {
  return {
    id: row.id,
    offerId: row.offer_id,
    minQuantity: row.min_quantity,
    maxQuantity: row.max_quantity ?? undefined,
    blockSize: row.block_size,
    amount: Number(row.amount),
  };
}

/**
 * Mapea una oferta con sus escalones (consultados aparte) y el nombre del
 * proveedor desde el embed `supplier`. Normaliza kind/status/commission con
 * defaults defensivos (los CHECK constraints de la BD garantizan valores
 * válidos).
 */
export function mapWholesaleOffer(
  row: WholesaleOfferRow,
  priceTierRows: WholesalePriceTierRow[] = [],
  commissionTierRows: WholesaleCommissionTierRow[] = [],
): WholesaleOffer {
  const commissionType = row.commission_type as WholesaleCommissionType;
  return {
    id: row.id,
    supplierId: row.supplier_id,
    supplierName: first(row.supplier)?.name ?? undefined,
    kind: row.kind === 'import' ? 'import' : 'normal',
    name: row.name,
    description: EMPTY_TO_UNDEFINED(row.description),
    images: row.images ?? [],
    notes: EMPTY_TO_UNDEFINED(row.notes),
    status: row.status === 'paused' ? 'paused' : 'active',
    packageUnit: EMPTY_TO_UNDEFINED(row.package_unit),
    unitsPerPackage: row.units_per_package ?? undefined,
    baseUnit: EMPTY_TO_UNDEFINED(row.base_unit),
    priceTiers: priceTierRows.map(mapPriceTier),
    commissionTiers: commissionTierRows.map(mapCommissionTier),
    containerPriceUsd: NULLABLE_NUMBER(row.container_price_usd),
    containerPriceCup: NULLABLE_NUMBER(row.container_price_cup),
    commissionType,
    commissionPercent: NULLABLE_NUMBER(row.commission_percent),
    commissionUnitBasis:
      row.commission_unit_basis === 'article' || row.commission_unit_basis === 'package'
        ? row.commission_unit_basis
        : undefined,
    commissionFixedAmount: NULLABLE_NUMBER(row.commission_fixed_amount),
    commissionCurrency:
      row.commission_currency === 'USD' || row.commission_currency === 'CUP'
        ? row.commission_currency
        : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: EMPTY_TO_UNDEFINED(row.deleted_at),
  };
}

export function toWholesaleOfferRow(input: WholesaleOfferInput): WholesaleOfferWriteRow {
  return {
    supplier_id: input.supplierId,
    kind: input.kind,
    name: input.name.trim(),
    description: input.description?.trim() || null,
    notes: input.notes?.trim() || null,
    status: input.status,
    package_unit: input.packageUnit?.trim() || null,
    units_per_package: input.unitsPerPackage ?? null,
    base_unit: input.baseUnit?.trim() || null,
    container_price_usd: input.containerPriceUsd ?? null,
    container_price_cup: input.containerPriceCup ?? null,
    commission_type: input.commissionType,
    commission_percent: input.commissionPercent ?? null,
    commission_unit_basis: input.commissionUnitBasis ?? null,
    commission_fixed_amount: input.commissionFixedAmount ?? null,
    commission_currency: input.commissionCurrency ?? null,
  };
}

export function toPriceTierRows(
  offerId: string,
  tiers: PriceTierInput[],
): WholesalePriceTierWriteRow[] {
  return tiers.map((t) => ({
    offer_id: offerId,
    min_quantity: t.minQuantity,
    max_quantity: t.maxQuantity ?? null,
    price_usd: t.priceUsd ?? null,
    price_cup: t.priceCup ?? null,
  }));
}

export function toCommissionTierRows(
  offerId: string,
  tiers: CommissionTierInput[],
): WholesaleCommissionTierWriteRow[] {
  return tiers.map((t) => ({
    offer_id: offerId,
    min_quantity: t.minQuantity,
    max_quantity: t.maxQuantity ?? null,
    block_size: t.blockSize,
    amount: t.amount,
  }));
}

// ─────────────────────────────────────────────────────────────────────
// Ventas mayoristas normales (wholesale_orders / wholesale_order_items)
// ─────────────────────────────────────────────────────────────────────

/**
 * Venta mayorista normal. Cliente de lista o nombre libre (con teléfono
 * opcional persistido). No se edita ítem por ítem tras crearse; sus ítems
 * guardan snapshots de la oferta. No hay `commission_total`: las
 * comisiones por ítem pueden estar en moneda distinta a la de la venta.
 */
export interface WholesaleOrder {
  id: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  channelId?: string;
  /** Moneda de pago de la venta; nunca se convierte. */
  currency: Currency;
  /** Estados y transiciones iguales a los pedidos actuales. */
  status: OrderStatus;
  notes?: string;
  subtotal: number;
  total: number;
  createdAt: string;
  updatedAt: string;
}

export interface WholesaleOrderWithItems extends WholesaleOrder {
  items: WholesaleOrderItem[];
}

export interface WholesaleOrderItem {
  id: string;
  wholesaleOrderId: string;
  offerId?: string;
  /** Snapshot del nombre de la oferta. */
  offerName: string;
  supplierId?: string;
  supplierName?: string;
  packageUnit: string;
  unitsPerPackage: number;
  baseUnit: string;
  quantityPackages: number;
  unitBasePrice: number;
  subtotal: number;
  commissionAmount: number;
  commissionCurrency: Currency;
  createdAt: string;
}

/** Ítem tal como llega del formulario: solo oferta y cantidad en empaques. */
export interface WholesaleOrderItemInput {
  offerId: string;
  quantityPackages: number;
}

/** Payload de creación de venta mayorista (estado inicial `pending`). */
export interface WholesaleOrderInput {
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  channelId?: string;
  currency: Currency;
  notes?: string;
  items: WholesaleOrderItemInput[];
}

export interface WholesaleOrderRow {
  id: string;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  channel_id: string | null;
  currency: string;
  status: string;
  notes: string | null;
  subtotal: number | string;
  total: number | string;
  created_at: string;
  updated_at: string;
}

export interface WholesaleOrderItemRow {
  id: string;
  wholesale_order_id: string;
  offer_id: string | null;
  offer_name: string;
  supplier_id: string | null;
  supplier_name: string | null;
  package_unit: string;
  units_per_package: number;
  base_unit: string;
  quantity_packages: number;
  unit_base_price: number | string;
  subtotal: number | string;
  commission_amount: number | string;
  commission_currency: string;
  created_at: string;
}

export function mapWholesaleOrder(row: WholesaleOrderRow): WholesaleOrder {
  return {
    id: row.id,
    customerId: EMPTY_TO_UNDEFINED(row.customer_id),
    customerName: row.customer_name,
    customerPhone: EMPTY_TO_UNDEFINED(row.customer_phone?.trim() ?? null),
    channelId: EMPTY_TO_UNDEFINED(row.channel_id),
    currency: row.currency === 'CUP' ? 'CUP' : 'USD',
    status: row.status as OrderStatus,
    notes: EMPTY_TO_UNDEFINED(row.notes),
    subtotal: Number(row.subtotal),
    total: Number(row.total),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapWholesaleOrderItem(row: WholesaleOrderItemRow): WholesaleOrderItem {
  return {
    id: row.id,
    wholesaleOrderId: row.wholesale_order_id,
    offerId: EMPTY_TO_UNDEFINED(row.offer_id),
    offerName: row.offer_name,
    supplierId: EMPTY_TO_UNDEFINED(row.supplier_id),
    supplierName: EMPTY_TO_UNDEFINED(row.supplier_name),
    packageUnit: row.package_unit,
    unitsPerPackage: row.units_per_package,
    baseUnit: row.base_unit,
    quantityPackages: row.quantity_packages,
    unitBasePrice: Number(row.unit_base_price),
    subtotal: Number(row.subtotal),
    commissionAmount: Number(row.commission_amount),
    commissionCurrency: row.commission_currency === 'CUP' ? 'CUP' : 'USD',
    createdAt: row.created_at,
  };
}

// ─────────────────────────────────────────────────────────────────────
// Reservas de importación (import_reservations)
// ─────────────────────────────────────────────────────────────────────

export type ImportReservationStatus =
  | 'reserved'
  | 'in_transit'
  | 'arrived'
  | 'delivered'
  | 'cancelled';

export const IMPORT_RESERVATION_STATUS_LABELS: Record<ImportReservationStatus, string> = {
  reserved: 'Reservado',
  in_transit: 'En tránsito',
  arrived: 'Llegó al puerto',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};

/**
 * Reserva de contenedores de importación para un cliente MIPYME con
 * permiso. Reserva 10% y saldo 90%, cada uno pendiente o pagado con fecha
 * ('YYYY-MM-DD'). Cancelable solo en `reserved`.
 */
export interface ImportReservation {
  id: string;
  customerId: string;
  customerName: string;
  offerId?: string;
  /** Snapshot del nombre de la oferta. */
  offerName: string;
  status: ImportReservationStatus;
  currency: Currency;
  containers: number;
  unitPrice: number;
  total: number;
  reserveAmount: number;
  balanceAmount: number;
  reservePaidAt?: string;
  balancePaidAt?: string;
  createdAt: string;
  updatedAt: string;
}

/** Payload de creación de reserva (revalidado en el servicio). */
export interface ImportReservationInput {
  customerId: string;
  offerId: string;
  containers: number;
  currency: Currency;
}

export interface ImportReservationRow {
  id: string;
  customer_id: string;
  customer_name: string;
  offer_id: string | null;
  offer_name: string;
  status: string;
  currency: string;
  containers: number;
  unit_price: number | string;
  total: number | string;
  reserve_amount: number | string;
  balance_amount: number | string;
  reserve_paid_at: string | null;
  balance_paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export function mapImportReservation(row: ImportReservationRow): ImportReservation {
  return {
    id: row.id,
    customerId: row.customer_id,
    customerName: row.customer_name,
    offerId: EMPTY_TO_UNDEFINED(row.offer_id),
    offerName: row.offer_name,
    status: row.status as ImportReservationStatus,
    currency: row.currency === 'CUP' ? 'CUP' : 'USD',
    containers: row.containers,
    unitPrice: Number(row.unit_price),
    total: Number(row.total),
    reserveAmount: Number(row.reserve_amount),
    balanceAmount: Number(row.balance_amount),
    reservePaidAt: EMPTY_TO_UNDEFINED(row.reserve_paid_at),
    balancePaidAt: EMPTY_TO_UNDEFINED(row.balance_paid_at),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
