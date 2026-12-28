import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BaseChartDirective } from 'ng2-charts';
import type { ChartConfiguration } from 'chart.js';
import { CURRENCIES, formatMoney } from '../../core/money';
import type { Currency } from '../../core/money';
import { currentMonthRange } from '../../core/finance';
import { formatReportedDate, type Scammer } from '../../core/scammer';
import type { CommissionSource } from '../../core/models/commission.model';
import { DateValueAccessorDirective, toIsoDate } from '../../shared/ui/date-value-accessor.directive';
import { ReportsService } from './reports.service';
import type { ReportData } from '../../core/reports';

/** Paleta del tema Coral (mismos valores que los tokens de `styles.css`). */
const COLORS = {
  primary: 'oklch(45.5% 0.14 29)',
  accent: 'oklch(74% 0.125 30)',
  pending: 'oklch(48% 0.1 65)',
  grid: 'oklch(87% 0.009 55)',
  muted: 'oklch(58% 0.013 45)',
};

const EMPTY_SALES = { retail: 0, wholesaleNormal: 0, import: 0, total: 0 };

const EMPTY_REPORT: ReportData = {
  sales: { USD: { ...EMPTY_SALES }, CUP: { ...EMPTY_SALES } },
  counts: { retailOrders: 0, wholesaleOrders: 0, importReservations: 0, scamReports: 0 },
  commissions: {
    USD: { settled: 0, pending: 0, bySource: { order: 0, wholesale: 0, import: 0 } },
    CUP: { settled: 0, pending: 0, bySource: { order: 0, wholesale: 0, import: 0 } },
  },
  byDay: [],
  scams: [],
};

const SOURCE_LABELS: Record<CommissionSource, string> = {
  order: 'Pedidos',
  wholesale: 'Mayoristas',
  import: 'Importación',
};

/**
 * Informe general del período: ventas minoristas y mayoristas (normales e
 * importación) por moneda, comisiones cobradas y pendientes, y reportes de
 * estafa. Todo se calcula al abrir la pantalla desde Supabase; no hay
 * tablas nuevas ni caché.
 */
@Component({
  selector: 'app-reports',
  imports: [FormsModule, DateValueAccessorDirective, BaseChartDirective],
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.scss',
})
export class ReportsComponent implements OnInit {
  private readonly reportsService = inject(ReportsService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly report = signal<ReportData>(EMPTY_REPORT);

  private readonly initialRange = currentMonthRange();
  readonly fromDate = signal<Date>(this.initialRange.from);
  readonly toDate = signal<Date>(this.initialRange.to);

  protected readonly fromIso = computed(() => toIsoDate(this.fromDate()));
  protected readonly toIso = computed(() => toIsoDate(this.toDate()));

  readonly currencies: Currency[] = [...CURRENCIES];
  readonly sources: CommissionSource[] = ['order', 'wholesale', 'import'];
  readonly scamColumns = ['name', 'phones', 'reportedBy', 'reportedAt'];

  /** Ventas por día (o por mes): dos ejes, uno por moneda. */
  readonly salesChart = computed<ChartConfiguration<'bar'>>(() => {
    const points = this.report().byDay;
    return {
      type: 'bar',
      data: {
        labels: points.map((p) => this.pointLabel(p.date)),
        datasets: [
          {
            label: 'USD',
            data: points.map((p) => p.usd),
            backgroundColor: COLORS.primary,
            yAxisID: 'y',
          },
          {
            label: 'CUP',
            data: points.map((p) => p.cup),
            backgroundColor: COLORS.accent,
            yAxisID: 'y1',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, position: 'left', grid: { color: COLORS.grid } },
          y1: {
            beginAtZero: true,
            position: 'right',
            grid: { drawOnChartArea: false },
          },
        },
        plugins: { legend: { position: 'bottom' } },
      },
    };
  });

  /** Cantidad de negocios por tipo (minorista, mayorista normal, importación). */
  readonly typeChart = computed<ChartConfiguration<'doughnut'>>(() => {
    const counts = this.report().counts;
    return {
      type: 'doughnut',
      data: {
        labels: ['Minorista', 'Mayorista normal', 'Importación'],
        datasets: [
          {
            data: [counts.retailOrders, counts.wholesaleOrders, counts.importReservations],
            backgroundColor: [COLORS.primary, COLORS.accent, COLORS.pending],
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
      },
    };
  });

  /** Montos mayoristas: normal e importación, separados por moneda. */
  readonly wholesaleChart = computed<ChartConfiguration<'bar'>>(() => {
    const sales = this.report().sales;
    return {
      type: 'bar',
      data: {
        labels: ['Normal', 'Importación'],
        datasets: [
          {
            label: 'USD',
            data: [sales.USD.wholesaleNormal, sales.USD.import],
            backgroundColor: COLORS.primary,
          },
          {
            label: 'CUP',
            data: [sales.CUP.wholesaleNormal, sales.CUP.import],
            backgroundColor: COLORS.accent,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, grid: { color: COLORS.grid } } },
        plugins: { legend: { position: 'bottom' } },
      },
    };
  });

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
    const from = this.fromDate();
    const to = this.toDate();
    if (from.getTime() > to.getTime()) {
      this.errorMessage.set('La fecha "Desde" no puede ser posterior a "Hasta".');
      return;
    }
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      this.report.set(await this.reportsService.report(from, to));
    } catch {
      this.errorMessage.set('No se pudieron cargar los reportes.');
    } finally {
      this.loading.set(false);
    }
  }

  money(value: number, currency: Currency): string {
    return formatMoney(value, currency);
  }

  sourceLabel(source: CommissionSource): string {
    return SOURCE_LABELS[source];
  }

  phoneList(scammer: Scammer): string {
    return scammer.phones.length > 0 ? scammer.phones.join(', ') : '—';
  }

  reportedBy(scammer: Scammer): string {
    return scammer.reportedBy ?? '—';
  }

  reportedDate(scammer: Scammer): string {
    return formatReportedDate(scammer.reportedAt);
  }

  /** `'YYYY-MM-DD'` → `'dd/MM'`; `'YYYY-MM'` → `'MM/YYYY'`. */
  private pointLabel(date: string): string {
    if (date.length === 7) return `${date.slice(5, 7)}/${date.slice(0, 4)}`;
    return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
  }
}
