import { Injectable } from '@angular/core';
import {
  buildFinanceSummary,
  expenseToMovement,
  sortMovementsDesc,
  startOfDay,
  endOfDay,
  toExpenseDateRange,
  type CurrencyAmount,
  type FinanceMovement,
  type FinanceSummary,
} from '../../core/finance';
import type { CommissionEntry } from '../../core/models/commission.model';
import type { CommissionStatus } from '../../core/models/commission.model';
import { CommissionService } from '../commissions/commission.service';
import { ExpenseService } from '../expenses/expense.service';

/**
 * Capa de datos del dashboard financiero.
 *
 * Decisiones de rango (documentadas por consistencia):
 * - Comisiones cobradas: status='settled' y `settled_at` dentro del rango
 *   (lo que importa es cuándo se cobró).
 * - Comisiones pendientes: status='pending' y `created_at` dentro del rango
 *   (informativo; las pendientes no tienen fecha de cobro).
 * - Gastos: `expense_date` dentro del rango (bordes inclusivos), delegando
 *   en `ExpenseService.list({ from, to })`; cada gasto conserva su moneda.
 * - Las comisiones se filtran en memoria con Date.parse entre
 *   startOfDay(from) y endOfDay(to).
 */
@Injectable({ providedIn: 'root' })
export class FinanceService {
  constructor(
    private readonly commissionService: CommissionService,
    private readonly expenseService: ExpenseService,
  ) {}

  /** Métricas del rango: cobradas, pendientes, gastos y neto (por moneda). */
  async summary(from: Date, to: Date): Promise<FinanceSummary> {
    const [collected, pending, expenses] = await Promise.all([
      this.commissionsInRange({ status: 'settled' as CommissionStatus }, from, to),
      this.commissionsInRange({ status: 'pending' as CommissionStatus }, from, to),
      this.expensesInRange(from, to),
    ]);

    return buildFinanceSummary({
      commissionsCollected: collected.map((c) => toCurrencyAmount(c)),
      commissionsPending: pending.map((c) => toCurrencyAmount(c)),
      expenses: expenses.map((e) => toCurrencyAmount(e)),
    });
  }

  /**
   * Movimientos unificados del rango, ordenados por fecha desc:
   * comisiones cobradas (+), comisiones pendientes (informativo) y gastos (−).
   */
  async movements(from: Date, to: Date): Promise<FinanceMovement[]> {
    const [collected, pending, expenses] = await Promise.all([
      this.commissionsInRange({ status: 'settled' as CommissionStatus }, from, to),
      this.commissionsInRange({ status: 'pending' as CommissionStatus }, from, to),
      this.expensesInRange(from, to),
    ]);

    const movements: FinanceMovement[] = [
      ...collected.map((c) => commissionMovement(c, 'commission_collected')),
      ...pending.map((c) => commissionMovement(c, 'commission_pending')),
      ...expenses.map(expenseToMovement),
    ];
    return sortMovementsDesc(movements);
  }

  /** Comisiones de un estado cuyo timestamp relevante está en el rango. */
  private async commissionsInRange(
    opts: { status: CommissionStatus },
    from: Date,
    to: Date,
  ): Promise<CommissionEntry[]> {
    const all = await this.commissionService.list({ status: opts.status });
    return all.filter((c) => {
      const ts = opts.status === 'settled' ? c.settledAt : c.createdAt;
      return this.inRange(ts, from, to);
    });
  }

  /** Gastos cuyo `expense_date` está en el rango (bordes inclusivos). */
  private expensesInRange(from: Date, to: Date) {
    const range = toExpenseDateRange(from, to);
    return this.expenseService.list({ from: range.fromDate, to: range.toDate });
  }

  /** true si el timestamp ISO está dentro de [startOfDay(from), endOfDay(to)]. */
  private inRange(ts: string | null | undefined, from: Date, to: Date): boolean {
    if (!ts) return false;
    const t = Date.parse(ts);
    if (Number.isNaN(t)) return false;
    return t >= startOfDay(from).getTime() && t <= endOfDay(to).getTime();
  }
}

function toCurrencyAmount(entry: {
  amount: number;
  currency: 'USD' | 'CUP';
}): CurrencyAmount {
  return { amount: entry.amount, currency: entry.currency };
}

function commissionMovement(
  c: CommissionEntry,
  kind: 'commission_collected' | 'commission_pending',
): FinanceMovement {
  const date = kind === 'commission_collected' ? c.settledAt : c.createdAt;
  const origin = `#${c.referenceId.slice(0, 8)}`;
  return {
    id: `${kind}-${c.id}`,
    kind,
    date: date ?? c.createdAt,
    label: c.productName ?? 'Comisión',
    detail: [c.customerName, `origen ${origin}`].filter(Boolean).join(' · ') || undefined,
    amount: c.amount,
    currency: c.currency,
  };
}
