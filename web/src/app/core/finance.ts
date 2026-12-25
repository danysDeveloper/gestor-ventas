import { roundMoney } from './commission';
import type { Expense } from './models/expense.model';

/**
 * Lógica pura del dashboard financiero: rangos de fecha inclusivos y
 * agregación de métricas. Separada de FinanceService para testear los
 * bordes del rango (Review Focus: gasto el primer/último día).
 */

export interface FinanceSummary {
  /** Comisiones cobradas (settled) con settled_at dentro del rango. */
  commissionsCollected: number;
  /**
   * Comisiones pendientes (status='pending') con created_at dentro del
   * rango. Solo informativo: NO entra en el neto.
   */
  commissionsPending: number;
  /** Gastos con expense_date dentro del rango (bordes inclusivos). */
  expenses: number;
  /** net = commissionsCollected − expenses (las pendientes no cuentan). */
  net: number;
}

export type MovementKind =
  | 'commission_collected'
  | 'commission_pending'
  | 'expense';

/** Movimiento unificado para la tabla del dashboard. `amount` siempre ≥ 0;
 *  el signo visual lo determina `kind`. */
export interface FinanceMovement {
  id: string;
  kind: MovementKind;
  /** ISO timestamp/fecha para ordenar y mostrar. */
  date: string;
  label: string;
  detail?: string;
  amount: number;
}

export const MOVEMENT_KIND_LABELS: Record<MovementKind, string> = {
  commission_collected: 'Comisión cobrada',
  commission_pending: 'Comisión pendiente',
  expense: 'Gasto',
};

/** Inicio del día local (00:00:00.000). */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

/** Fin del día local (23:59:59.999) — hace el borde `to` inclusivo. */
export function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

/** Rango del mes actual: primer y último día como Date (medianoche local). */
export function currentMonthRange(now: Date = new Date()): { from: Date; to: Date } {
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from, to };
}

/**
 * Convierte un rango de Date a timestamps ISO inclusivos para columnas
 * timestamptz (commissions.created_at / settled_at).
 */
export function toIsoRange(from: Date, to: Date): { fromIso: string; toIso: string } {
  return {
    fromIso: startOfDay(from).toISOString(),
    toIso: endOfDay(to).toISOString(),
  };
}

/**
 * Convierte un rango de Date a 'YYYY-MM-DD' para la columna `date`
 * expenses.expense_date. PostgREST compara fechas como strings ISO, así que
 * `gte(fechaDesde)` / `lte(fechaHasta)` incluyen ambos bordes.
 */
export function toExpenseDateRange(
  from: Date,
  to: Date,
): { fromDate: string; toDate: string } {
  const fmt = (d: Date): string =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { fromDate: fmt(from), toDate: fmt(to) };
}

/**
 * Suma montos y calcula el neto. Función pura: recibe los totales ya
 * filtrados por rango/exclusiones desde la capa de datos.
 */
export function buildFinanceSummary(input: {
  commissionsCollected: number;
  commissionsPending: number;
  expenses: number;
}): FinanceSummary {
  const commissionsCollected = roundMoney(input.commissionsCollected);
  const commissionsPending = roundMoney(input.commissionsPending);
  const expenses = roundMoney(input.expenses);
  return {
    commissionsCollected,
    commissionsPending,
    expenses,
    net: roundMoney(commissionsCollected - expenses),
  };
}

/**
 * Mapea un gasto a movimiento. La fecha 'YYYY-MM-DD' se ancla a mediodía UTC
 * para que DatePipe no la muestre un día antes en zonas UTC−.
 */
export function expenseToMovement(e: Expense): FinanceMovement {
  return {
    id: `expense-${e.id}`,
    kind: 'expense',
    date: `${e.expenseDate}T12:00:00.000Z`,
    label: e.description?.trim() || e.category,
    detail: e.description?.trim() ? e.category : undefined,
    amount: e.amount,
  };
}

/** Ordena movimientos por fecha descendente (ISO strings comparables). */
export function sortMovementsDesc(movements: FinanceMovement[]): FinanceMovement[] {
  return [...movements].sort((a, b) => b.date.localeCompare(a.date));
}
