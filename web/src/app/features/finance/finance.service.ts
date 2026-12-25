import { Injectable, inject } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import {
  buildFinanceSummary,
  expenseToMovement,
  sortMovementsDesc,
  toExpenseDateRange,
  toIsoRange,
  type FinanceMovement,
  type FinanceSummary,
} from '../../core/finance';
import {
  mapCommissionEntry,
  type CommissionEntry,
  type CommissionJoinRow,
  type CommissionStatus,
} from '../../core/models/commission.model';
import { ExpenseService } from '../expenses/expense.service';

/** Literal PostgREST `in (...)` con los estados cuyas comisiones no son financieras. */
const EXCLUDED_ORDER_STATUSES_IN = '(cancelled,returned)';

/**
 * Capa de datos del dashboard financiero.
 *
 * Decisiones de rango (documentadas por consistencia):
 * - Comisiones cobradas: status='settled' y `settled_at` dentro del rango
 *   (no created_at: lo que importa es cuándo se cobró).
 * - Comisiones pendientes: status='pending' y `created_at` dentro del rango
 *   (informativo; las pendientes no tienen fecha de cobro).
 * - Gastos: `expense_date` dentro del rango, bordes inclusivos.
 * - En todos los casos se excluyen comisiones de pedidos cancelled/returned
 *   vía `orders!inner` + filtro en el embed (mismo criterio que
 *   CommissionService.list).
 */
@Injectable({ providedIn: 'root' })
export class FinanceService {
  private readonly expenseService = inject(ExpenseService);
  private readonly table = () => supabase.from('commissions');

  /** Métricas del rango: cobradas, pendientes, gastos y neto. */
  async summary(from: Date, to: Date): Promise<FinanceSummary> {
    const { fromIso, toIso } = toIsoRange(from, to);
    const expenseRange = toExpenseDateRange(from, to);
    const [collected, pending, expenses] = await Promise.all([
      this.commissionsInRange({
        status: 'settled',
        dateField: 'settled_at',
        fromIso,
        toIso,
      }),
      this.commissionsInRange({
        status: 'pending',
        dateField: 'created_at',
        fromIso,
        toIso,
      }),
      this.expenseService.list({ from: expenseRange.fromDate, to: expenseRange.toDate }),
    ]);

    const sum = (rows: { amount: number }[]) =>
      rows.reduce((acc, r) => acc + r.amount, 0);
    return buildFinanceSummary({
      commissionsCollected: sum(collected),
      commissionsPending: sum(pending),
      expenses: sum(expenses),
    });
  }

  /**
   * Movimientos unificados del rango, ordenados por fecha desc:
   * comisiones cobradas (+), comisiones pendientes (informativo) y gastos (−).
   */
  async movements(from: Date, to: Date): Promise<FinanceMovement[]> {
    const { fromIso, toIso } = toIsoRange(from, to);
    const expenseRange = toExpenseDateRange(from, to);
    const [collected, pending, expenses] = await Promise.all([
      this.commissionsInRange({
        status: 'settled',
        dateField: 'settled_at',
        fromIso,
        toIso,
      }),
      this.commissionsInRange({
        status: 'pending',
        dateField: 'created_at',
        fromIso,
        toIso,
      }),
      this.expenseService.list({ from: expenseRange.fromDate, to: expenseRange.toDate }),
    ]);

    const commissionMovement = (
      c: CommissionEntry,
      kind: 'commission_collected' | 'commission_pending',
    ): FinanceMovement => ({
      id: `${kind}-${c.id}`,
      kind,
      date: (kind === 'commission_collected' ? c.settledAt : undefined) ?? c.createdAt,
      label: c.productName ?? `Comisión pedido #${c.orderId.slice(0, 8)}`,
      detail:
        kind === 'commission_pending'
          ? [c.orderCustomerName, c.productName ? `Pedido #${c.orderId.slice(0, 8)}` : undefined]
              .filter(Boolean)
              .join(' · ') || undefined
          : c.orderCustomerName,
      amount: c.amount,
    });

    return sortMovementsDesc([
      ...collected.map((c) => commissionMovement(c, 'commission_collected')),
      ...pending.map((c) => commissionMovement(c, 'commission_pending')),
      ...expenses.map(expenseToMovement),
    ]);
  }

  /**
   * Comisiones de un estado con su fecha relevante en el rango.
   * `orders!inner` + `.not(order.status, in ...)` excluye cancelled/returned:
   * sin inner join el filtro solo anularía el embed (LEFT JOIN).
   */
  private async commissionsInRange(opts: {
    status: CommissionStatus;
    dateField: 'created_at' | 'settled_at';
    fromIso: string;
    toIso: string;
  }): Promise<CommissionEntry[]> {
    const { data, error } = await this.table()
      .select('*, order:orders!inner(*), item:order_items(product_name)')
      .eq('status', opts.status)
      .gte(opts.dateField, opts.fromIso)
      .lte(opts.dateField, opts.toIso)
      .not('order.status', 'in', EXCLUDED_ORDER_STATUSES_IN)
      .order(opts.dateField, { ascending: false });
    if (error) throw error;
    return ((data ?? []) as CommissionJoinRow[]).map(mapCommissionEntry);
  }
}
