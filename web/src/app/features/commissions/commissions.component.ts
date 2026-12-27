import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CheckCircle } from '@primeicons/angular/check-circle';
import { Undo } from '@primeicons/angular/undo';
import {
  COMMISSION_SOURCE_LABELS,
  COMMISSION_STATUS_LABELS,
  commissionRoute,
  summarizeCommissions,
  type CommissionEntry,
  type CommissionStatus,
} from '../../core/models/commission.model';
import { ORDER_STATUS_LABELS } from '../../core/order-state';
import { IMPORT_RESERVATION_STATUS_LABELS } from '../../core/models/wholesale.model';
import { CURRENCIES, formatMoney } from '../../core/money';
import type { Currency } from '../../core/money';
import type { OrderStatus } from '../../core/models/order.model';
import type { ImportReservationStatus } from '../../core/models/wholesale.model';
import { DateValueAccessorDirective } from '../../shared/ui/date-value-accessor.directive';
import { showToast } from '../../shared/ui/swal';
import { CommissionService } from './commission.service';

const ALL_STATUSES = 'all';
type StatusFilter = CommissionStatus | typeof ALL_STATUSES;

const startOfDay = (d: Date): Date =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
const endOfDay = (d: Date): Date =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

@Component({
  selector: 'app-commissions',
  imports: [
    DatePipe,
    NgClass,
    FormsModule,
    RouterLink,
    DateValueAccessorDirective,
    CheckCircle,
    Undo,
  ],
  templateUrl: './commissions.component.html',
  styleUrl: './commissions.component.scss',
})
export class CommissionsComponent implements OnInit {
  private readonly commissionService = inject(CommissionService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly statusFilter = signal<StatusFilter>(ALL_STATUSES);
  readonly fromDate = signal<Date | null>(null);
  readonly toDate = signal<Date | null>(null);
  readonly entries = signal<CommissionEntry[]>([]);
  private readonly selected = signal<ReadonlySet<string>>(new Set());

  readonly statusOptions: { value: StatusFilter; label: string }[] = [
    { value: ALL_STATUSES, label: 'Todas' },
    { value: 'pending', label: COMMISSION_STATUS_LABELS.pending },
    { value: 'settled', label: COMMISSION_STATUS_LABELS.settled },
  ];

  readonly displayedColumns = [
    'select',
    'origin',
    'reference',
    'customer',
    'item',
    'amount',
    'status',
    'date',
    'actions',
  ];

  /** Totales por moneda (Pendientes/Cobradas) de las comisiones visibles. */
  readonly totals = computed(() => summarizeCommissions(this.entries()));

  /** Monedas soportadas (USD/CUP) para los bloques de total. */
  readonly currencies: Currency[] = [...CURRENCIES];

  readonly allSelected = computed(() => {
    const rows = this.entries();
    const sel = this.selected();
    return rows.length > 0 && rows.every((c) => sel.has(c.id));
  });

  readonly someSelected = computed(() => {
    const sel = this.selected();
    return this.entries().some((c) => sel.has(c.id));
  });

  readonly pendingSelectedCount = computed(
    () =>
      this.entries().filter((c) => c.status === 'pending' && this.selected().has(c.id))
        .length,
  );

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const status = this.statusFilter();
      const from = this.fromDate();
      const to = this.toDate();
      const entries = await this.commissionService.list({
        status: status === ALL_STATUSES ? undefined : status,
        from: from ? startOfDay(from).toISOString() : undefined,
        to: to ? endOfDay(to).toISOString() : undefined,
      });
      this.entries.set(entries);
      this.selected.set(new Set());
    } catch {
      this.errorMessage.set('No se pudieron cargar las comisiones.');
    } finally {
      this.loading.set(false);
    }
  }

  isSelected(id: string): boolean {
    return this.selected().has(id);
  }

  toggle(id: string, checked: boolean): void {
    const next = new Set(this.selected());
    if (checked) next.add(id);
    else next.delete(id);
    this.selected.set(next);
  }

  toggleAll(checked: boolean): void {
    this.selected.set(
      checked ? new Set(this.entries().map((c) => c.id)) : new Set(),
    );
  }

  orderRef(c: CommissionEntry): string {
    return `#${c.referenceId.slice(0, 8)}`;
  }

  /** Ruta del detalle del negocio de origen (RouterLink). */
  referenceRoute(c: CommissionEntry): string {
    return commissionRoute(c);
  }

  originLabel(c: CommissionEntry): string {
    return COMMISSION_SOURCE_LABELS[c.source] ?? c.source;
  }

  /** Etiqueta del estado del negocio según su origen. */
  businessStatusLabel(c: CommissionEntry): string {
    const status = c.businessStatus;
    if (!status) return '—';
    if (c.source === 'import') {
      return IMPORT_RESERVATION_STATUS_LABELS[status as ImportReservationStatus];
    }
    return ORDER_STATUS_LABELS[status as OrderStatus];
  }

  statusLabel(status: CommissionStatus): string {
    return COMMISSION_STATUS_LABELS[status];
  }

  money(value: number, currency: Currency): string {
    return formatMoney(value, currency);
  }

  pendingTotal(currency: Currency): number {
    return this.totals()[currency].pending;
  }

  settledTotal(currency: Currency): number {
    return this.totals()[currency].settled;
  }

  async settle(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    try {
      await this.commissionService.settle(ids);
      showToast('success', 'Comisiones marcadas como cobradas', 3000);
      await this.load();
    } catch {
      showToast('error', 'No se pudieron marcar las comisiones', 4000);
    }
  }

  async unsettle(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    try {
      await this.commissionService.unsettle(ids);
      showToast('success', 'Comisiones desmarcadas', 3000);
      await this.load();
    } catch {
      showToast('error', 'No se pudieron desmarcar las comisiones', 4000);
    }
  }

  settleSelected(): void {
    const ids = this.entries()
      .filter((c) => c.status === 'pending' && this.selected().has(c.id))
      .map((c) => c.id);
    void this.settle(ids);
  }
}
