import type { CommissionType } from './models/product.model';

/**
 * Redondeo monetario a 2 decimales (numeric(12,2) en Postgres).
 * EPSILON evita errores de punto flotante en casos como 1.005.
 */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Comisión de una línea de pedido. Función pura.
 * - `percent`: comisión = total de línea (unitPrice * qty) * value / 100
 * - `fixed`:   comisión = value * qty
 * Siempre redondeada a 2 decimales.
 */
export function calculateLineCommission(
  commission: { commissionType: CommissionType; commissionValue: number },
  unitPrice: number,
  quantity: number,
): number {
  if (commission.commissionType === 'percent') {
    const lineTotal = roundMoney(unitPrice * quantity);
    return roundMoney((lineTotal * commission.commissionValue) / 100);
  }
  return roundMoney(commission.commissionValue * quantity);
}
