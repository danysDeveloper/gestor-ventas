/**
 * Lógica pura de ofertas mayoristas: validación del input del formulario,
 * búsqueda de escalones por cantidad y cálculo de líneas de venta.
 * Funciones puras, testeables sin Angular. El dinero nunca se convierte
 * entre monedas; los montos se redondean a 2 decimales con `roundMoney`.
 */
import { roundMoney } from './commission';
import type { Currency } from './money';
import type { Customer } from './models/customer.model';
import type {
  CommissionTier,
  CommissionTierInput,
  ImportReservationStatus,
  PriceTier,
  PriceTierInput,
  WholesaleCommissionType,
  WholesaleOffer,
  WholesaleOfferInput,
} from './models/wholesale.model';

const COMMISSION_TYPES: readonly WholesaleCommissionType[] = [
  'percent',
  'per_unit',
  'fixed_min_purchase',
  'fixed_per_container',
];

const isPositiveInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1;

interface LadderTier {
  minQuantity: number;
  maxQuantity?: number;
}

/**
 * Valida una escalera de escalones: ≥ 1 escalón, primer mínimo entero ≥ 1,
 * cada escalón salvo el último con máximo válido y contiguo con el
 * siguiente, y último escalón abierto. Devuelve los errores encontrados.
 */
function validateLadder(tiers: LadderTier[], label: string): string[] {
  const errors: string[] = [];
  if (tiers.length === 0) {
    errors.push(`La oferta necesita al menos un escalón de ${label}`);
    return errors;
  }
  if (!isPositiveInt(tiers[0].minQuantity)) {
    errors.push(`El primer escalón de ${label} debe empezar en 1 o más`);
  }
  for (let i = 0; i < tiers.length; i++) {
    const tier = tiers[i];
    if (!isPositiveInt(tier.minQuantity)) {
      errors.push(`Cada escalón de ${label} necesita una cantidad mínima entera mayor que 0`);
      break;
    }
    if (i === tiers.length - 1) {
      if (tier.maxQuantity !== undefined) {
        errors.push(`El último escalón de ${label} no debe tener cantidad máxima`);
      }
    } else {
      const next = tiers[i + 1];
      if (!isPositiveInt(tier.maxQuantity) || tier.maxQuantity < tier.minQuantity) {
        errors.push(
          `Cada escalón de ${label} salvo el último necesita una cantidad máxima válida`,
        );
      } else if (!isPositiveInt(next?.minQuantity) || next.minQuantity !== tier.maxQuantity + 1) {
        errors.push(`Los escalones de ${label} deben estar en orden y ser contiguos`);
      }
    }
  }
  return errors;
}

/**
 * Valida el input de oferta del formulario (S1). Lista vacía = válido.
 * Reglas: proveedor y nombre obligatorios; normal exige empaque/unidad
 * base/unidades por empaque y escalones de precio contiguos con último
 * abierto; import exige precio por contenedor y comisión
 * `fixed_per_container`; la configuración de comisión debe ser coherente
 * con el tipo de oferta.
 */
export function validateOfferInput(input: WholesaleOfferInput): string[] {
  const errors: string[] = [];

  if (!input?.supplierId?.trim()) errors.push('El proveedor es obligatorio');
  if (!input?.name?.trim()) errors.push('El nombre es obligatorio');
  const kind = input?.kind;
  if (kind !== 'normal' && kind !== 'import') errors.push('El tipo de oferta no es válido');
  const status = input?.status;
  if (status !== 'active' && status !== 'paused') {
    errors.push('El estado de la oferta no es válido');
  }
  const commissionType = input?.commissionType;
  if (!COMMISSION_TYPES.includes(commissionType)) {
    errors.push('El tipo de comisión no es válido');
  }

  const isCurrency = (v: unknown): v is Currency => v === 'USD' || v === 'CUP';
  const hasPrice = (v: unknown): v is number => typeof v === 'number' && v >= 0;

  if (kind === 'import') {
    if (!hasPrice(input.containerPriceUsd) && !hasPrice(input.containerPriceCup)) {
      errors.push('La oferta de importación necesita precio por contenedor en USD o CUP');
    }
    if (commissionType !== 'fixed_per_container') {
      errors.push('Una oferta de importación usa comisión fija por contenedor');
    } else {
      if (!hasPrice(input.commissionFixedAmount)) {
        errors.push('El monto de la comisión debe ser mayor o igual a 0');
      }
      if (!isCurrency(input.commissionCurrency)) {
        errors.push('La comisión necesita una moneda (USD o CUP)');
      }
    }
    if (
      input.packageUnit?.trim() ||
      input.unitsPerPackage != null ||
      input.baseUnit?.trim() ||
      (input.priceTiers?.length ?? 0) > 0 ||
      (input.commissionTiers?.length ?? 0) > 0
    ) {
      errors.push('Una oferta de importación no usa empaque ni escalones');
    }
    return errors;
  }

  if (kind === 'normal') {
    if (commissionType === 'fixed_per_container') {
      errors.push('Una oferta normal no usa comisión por contenedor');
      return errors;
    }
    if (!input.packageUnit?.trim()) errors.push('El empaque es obligatorio');
    if (!input.baseUnit?.trim()) errors.push('La unidad base es obligatoria');
    if (!isPositiveInt(input.unitsPerPackage)) {
      errors.push('Las unidades por empaque deben ser al menos 1');
    }

    const priceTiers: PriceTierInput[] = input.priceTiers ?? [];
    errors.push(...validateLadder(priceTiers, 'precio'));
    for (const tier of priceTiers) {
      if (!hasPrice(tier.priceUsd) && !hasPrice(tier.priceCup)) {
        errors.push('Cada escalón de precio necesita precio en USD o CUP');
        break;
      }
    }

    switch (commissionType) {
      case 'percent':
        if (
          typeof input.commissionPercent !== 'number' ||
          input.commissionPercent < 0 ||
          input.commissionPercent > 100
        ) {
          errors.push('El porcentaje de comisión debe estar entre 0 y 100');
        }
        break;
      case 'per_unit':
        if (input.commissionUnitBasis !== 'article' && input.commissionUnitBasis !== 'package') {
          errors.push('La comisión por unidad necesita una base (artículo o empaque)');
        }
        if (!hasPrice(input.commissionFixedAmount)) {
          errors.push('El monto de la comisión debe ser mayor o igual a 0');
        }
        if (!isCurrency(input.commissionCurrency)) {
          errors.push('La comisión necesita una moneda (USD o CUP)');
        }
        break;
      case 'fixed_min_purchase': {
        const commissionTiers: CommissionTierInput[] = input.commissionTiers ?? [];
        if (!isCurrency(input.commissionCurrency)) {
          errors.push('La comisión necesita una moneda (USD o CUP)');
        }
        errors.push(...validateLadder(commissionTiers, 'comisión'));
        const priceMin = input.priceTiers?.[0]?.minQuantity;
        const commissionMin = commissionTiers[0]?.minQuantity;
        if (isPositiveInt(priceMin) && commissionMin !== priceMin) {
          errors.push(`El primer escalón de comisión debe empezar en ${priceMin}`);
        }
        for (const tier of commissionTiers) {
          if (!isPositiveInt(tier.blockSize)) {
            errors.push('El tamaño de bloque debe ser al menos 1');
          }
          if (!hasPrice(tier.amount)) {
            errors.push('El monto por bloque debe ser mayor o igual a 0');
          }
        }
        break;
      }
      default:
        errors.push('El tipo de comisión no es válido');
    }
  }

  return errors;
}

/**
 * Escalón de precio aplicable a una cantidad de empaques (mínimo inclusivo,
 * máximo inclusivo, último escalón abierto). `undefined` si está por debajo
 * del mínimo de compra.
 */
export function findPriceTier(
  tiers: PriceTier[],
  quantityPackages: number,
): PriceTier | undefined {
  return tiers.find(
    (t) =>
      quantityPackages >= t.minQuantity &&
      (t.maxQuantity === undefined || quantityPackages <= t.maxQuantity),
  );
}

/** Escalón de comisión `fixed_min_purchase` aplicable a la cantidad. */
export function findCommissionTier(
  tiers: CommissionTier[],
  quantityPackages: number,
): CommissionTier | undefined {
  return tiers.find(
    (t) =>
      quantityPackages >= t.minQuantity &&
      (t.maxQuantity === undefined || quantityPackages <= t.maxQuantity),
  );
}

/** Resultado del cálculo de una línea de venta mayorista. */
export interface WholesaleLineCalc {
  /** Precio por unidad base del escalón aplicado. */
  unitBasePrice: number;
  /** Unidades base totales: quantityPackages × unitsPerPackage. */
  unitsTotal: number;
  subtotal: number;
  commissionAmount: number;
  commissionCurrency: Currency;
}

/**
 * Calcula una línea de venta mayorista (S2): aplica el escalón de precio a
 * TODAS las unidades base y calcula la comisión según el tipo de la oferta.
 * - `percent`: % del subtotal, en la moneda de la venta.
 * - `per_unit`: monto fijo × artículos (unidades base) o empaques, en la
 *   moneda propia de la comisión.
 * - `fixed_min_purchase`: monto × bloques completos del escalón de comisión,
 *   en la moneda propia.
 * Lanza `Error` con mensaje en español si la cantidad está por debajo del
 * mínimo o la moneda no tiene precio en el escalón.
 */
export function computeWholesaleLine(
  offer: WholesaleOffer,
  quantityPackages: number,
  currency: Currency,
): WholesaleLineCalc {
  if (offer.kind !== 'normal') {
    throw new Error('La oferta no es de tipo normal');
  }
  if (!Number.isInteger(quantityPackages) || quantityPackages < 1) {
    throw new Error('La cantidad debe ser al menos 1 empaque');
  }
  if (!offer.unitsPerPackage || offer.unitsPerPackage < 1) {
    throw new Error('La oferta no tiene unidades por empaque');
  }
  const tiers = offer.priceTiers ?? [];
  const tier = findPriceTier(tiers, quantityPackages);
  if (!tier) {
    const min = tiers[0]?.minQuantity;
    throw new Error(
      `La cantidad mínima de compra es ${min} ${offer.packageUnit ?? 'empaques'}`.replace(
        '  ',
        ' ',
      ),
    );
  }
  const price = currency === 'USD' ? tier.priceUsd : tier.priceCup;
  if (price === undefined || price === null) {
    throw new Error(`La oferta no tiene precio en ${currency}`);
  }

  const unitsTotal = quantityPackages * offer.unitsPerPackage;
  const subtotal = roundMoney(unitsTotal * price);

  let commissionAmount: number;
  switch (offer.commissionType) {
    case 'percent': {
      const percent = offer.commissionPercent ?? 0;
      commissionAmount = roundMoney((subtotal * percent) / 100);
      break;
    }
    case 'per_unit': {
      const basis = offer.commissionUnitBasis === 'package' ? quantityPackages : unitsTotal;
      commissionAmount = roundMoney((offer.commissionFixedAmount ?? 0) * basis);
      break;
    }
    case 'fixed_min_purchase': {
      const commissionTier = findCommissionTier(
        offer.commissionTiers ?? [],
        quantityPackages,
      );
      if (!commissionTier) {
        throw new Error('La cantidad no alcanza el mínimo de la comisión');
      }
      const blocks = Math.floor(quantityPackages / commissionTier.blockSize);
      commissionAmount = roundMoney(blocks * commissionTier.amount);
      break;
    }
    default:
      throw new Error('La oferta tiene un tipo de comisión no válido para ventas');
  }

  const commissionCurrency =
    offer.commissionType === 'percent'
      ? currency
      : offer.commissionCurrency ?? currency;

  return {
    unitBasePrice: price,
    unitsTotal,
    subtotal,
    commissionAmount,
    commissionCurrency,
  };
}

/**
 * Formatea una fecha 'YYYY-MM-DD' como 'DD/MM/YYYY'; valores vacíos o
 * inválidos (incluye 30 de febrero) → '—'.
 */
export function formatIsoDate(value?: string | null): string {
  if (!value) return '—';
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return '—';
  const date = new Date(Date.UTC(y, m - 1, d));
  if (
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== m - 1 ||
    date.getUTCDate() !== d
  ) {
    return '—';
  }
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

// ─────────────────────────────────────────────────────────────────────
// Reservas de importación
// ─────────────────────────────────────────────────────────────────────

/**
 * Máquina de estados de reservas de importación:
 * `reserved → in_transit → arrived → delivered`, con `cancelled` solo
 * desde `reserved`. `delivered` y `cancelled` son terminales.
 */
export const IMPORT_RESERVATION_TRANSITIONS: Record<
  ImportReservationStatus,
  ImportReservationStatus[]
> = {
  reserved: ['in_transit', 'cancelled'],
  in_transit: ['arrived'],
  arrived: ['delivered'],
  delivered: [],
  cancelled: [],
};

/** Flujo directo para pintar el stepper del detalle. */
export const IMPORT_RESERVATION_FLOW: readonly ImportReservationStatus[] = [
  'reserved',
  'in_transit',
  'arrived',
  'delivered',
];

/** true si la transición `from → to` está permitida. */
export function canTransitionReservation(
  from: ImportReservationStatus,
  to: ImportReservationStatus,
): boolean {
  return IMPORT_RESERVATION_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Elegible para reservar importaciones: MIPYME y con permiso. */
export function isCustomerImportEligible(
  customer: Pick<Customer, 'isMipyme' | 'hasImportPermit'>,
): boolean {
  return customer.isMipyme && customer.hasImportPermit;
}

/** Resultado del cálculo de una reserva de importación. */
export interface ImportReservationCalc {
  unitPrice: number;
  total: number;
  /** 10% del total, redondeado a 2 decimales. */
  reserveAmount: number;
  /** 90% restante: total − reserva (cuadra exacto). */
  balanceAmount: number;
  /** Comisión fija × contenedores. */
  commissionAmount: number;
  commissionCurrency: Currency;
}

/**
 * Calcula una reserva de importación (S4): total = precio por contenedor ×
 * contenedores; reserva 10% y saldo 90% (reserva + saldo = total exacto);
 * comisión fija por contenedor × contenedores, en la moneda propia de la
 * comisión de la oferta. Lanza `Error` en español si la oferta no es de
 * importación, los contenedores no son un entero ≥ 1 o la moneda pedida
 * no tiene precio.
 */
export function computeImportReservation(
  offer: WholesaleOffer,
  containers: number,
  currency: Currency,
): ImportReservationCalc {
  if (offer.kind !== 'import') {
    throw new Error('La oferta no es de importación');
  }
  if (!Number.isInteger(containers) || containers < 1) {
    throw new Error('La reserva debe ser de al menos 1 contenedor');
  }
  const unitPrice = currency === 'USD' ? offer.containerPriceUsd : offer.containerPriceCup;
  if (unitPrice === undefined || unitPrice === null) {
    throw new Error(`La oferta no tiene precio en ${currency}`);
  }
  const total = roundMoney(unitPrice * containers);
  const reserveAmount = roundMoney(total * 0.1);
  const balanceAmount = roundMoney(total - reserveAmount);
  const commissionAmount = roundMoney((offer.commissionFixedAmount ?? 0) * containers);
  return {
    unitPrice,
    total,
    reserveAmount,
    balanceAmount,
    commissionAmount,
    commissionCurrency: offer.commissionCurrency ?? currency,
  };
}
