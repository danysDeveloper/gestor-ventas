import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Receipt } from '@primeicons/angular/receipt';
import {
  MOVEMENT_KIND_LABELS,
  currentMonthRange,
  type FinanceMovement,
  type FinanceSummary,
  type MovementKind,
} from '../../core/finance';
import { DateValueAccessorDirective, toIsoDate } from '../../shared/ui/date-value-accessor.directive';
import { FinanceService } from './finance.service';

const EMPTY_SUMMARY: FinanceSummary = {
  commissionsCollected: 0,
  commissionsPending: 0,
  expenses: 0,
  net: 0,
};

@Component({
  selector: 'app-finance',
  imports: [DatePipe, FormsModule, RouterLink, DateValueAccessorDirective, Receipt],
  templateUrl: './finance.component.html',
  styleUrl: './finance.component.scss',
})
export class FinanceComponent implements OnInit {
  private readonly financeService = inject(FinanceService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly summary = signal<FinanceSummary>(EMPTY_SUMMARY);
  readonly movements = signal<FinanceMovement[]>([]);

  private readonly initialRange = currentMonthRange();
  readonly fromDate = signal<Date>(this.initialRange.from);
  readonly toDate = signal<Date>(this.initialRange.to);

  /** Límites del picker nativo: "Desde" no puede exceder "Hasta" y viceversa. */
  protected readonly fromIso = computed(() => toIsoDate(this.fromDate()));
  protected readonly toIso = computed(() => toIsoDate(this.toDate()));

  readonly displayedColumns = ['date', 'description', 'kind', 'amount'];

  ngOnInit(): void {
    void this.load();
  }

  changeFrom(value: Date | null): void {
    if (!value) return;
    this.fromDate.set(value);
    void this.load();
  }

  changeTo(value: Date | null): void {
    if (!value) return;
    this.toDate.set(value);
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const from = this.fromDate();
      const to = this.toDate();
      if (from.getTime() > to.getTime()) {
        this.errorMessage.set('La fecha "Desde" no puede ser posterior a "Hasta".');
        this.loading.set(false);
        return;
      }
      const [summary, movements] = await Promise.all([
        this.financeService.summary(from, to),
        this.financeService.movements(from, to),
      ]);
      this.summary.set(summary);
      this.movements.set(movements);
    } catch {
      this.errorMessage.set('No se pudieron cargar los datos financieros.');
    } finally {
      this.loading.set(false);
    }
  }

  kindLabel(kind: MovementKind): string {
    return MOVEMENT_KIND_LABELS[kind];
  }

  /** Monto con signo: + cobradas, − gastos; pendientes sin signo (informativo). */
  signedAmount(m: FinanceMovement): string {
    if (m.kind === 'expense') return `−$${m.amount.toFixed(2)}`;
    if (m.kind === 'commission_collected') return `+$${m.amount.toFixed(2)}`;
    return `$${m.amount.toFixed(2)}`;
  }

  amountClass(m: FinanceMovement): string {
    switch (m.kind) {
      case 'commission_collected':
        return 'amount-positive';
      case 'expense':
        return 'amount-negative';
      default:
        return 'amount-neutral';
    }
  }

  money(value: number): string {
    return `$${value.toFixed(2)}`;
  }
}
