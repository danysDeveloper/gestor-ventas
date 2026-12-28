import { roundMoney } from './commission';
import { endOfDay, startOfDay, toExpenseDateRange, toIsoRange } from './finance';
import type { Currency } from './money';
import { isCommissionExcluded } from './models/commission.model';
import type { CommissionEntry, CommissionSource } from './models/commission.model';
import type { OrderStatus } from './models/order.model';
import type { ImportReservationStatus } from './models/wholesale.model';
import type { Scammer } from './scammer';

/**
 * Lógica pura del informe general de ventas: filas mínimas de cada origen,
 * filtradas por rango y agregadas por moneda. Nunca convierte USD ↔ CUP.
 *
 * Reglas:
 * - Pedido normal = minorista y siempre en USD (`orders` no tiene moneda).
 * - Venta mayorista normal (`wholesale_orders`) = su propia moneda.
 * - Reserva de importación (`import_reservations`) = su propia moneda.
 * - Se excluyen de los montos los negocios cancelados o devueltos; los
 *   conteos incluyen todos los registros del rango.
 * - Comisión cobrada = `settled` con `settled_at` en el rango;
 *   pendiente = `pending` con `created_at` en el rango (igual que Finanzas).
 */

export interface ReportOrder {
  id: string;
  status: OrderStatus;
  total: number;
  createdAt: string;
}

export interface ReportWholesaleOrder {
  id: string;
  status: OrderStatus;
  currency: Currency;
  total: number;
  createdAt: string;
}

export interface ReportReservation {
  id: string;
  status: ImportReservationStatus;
  currency: Currency;
  total: number;
  createdAt: string;
}

/** Montos de una moneda por tipo de negocio. */
export interface SalesByType {
  retail: number;
  wholesaleNormal: number;
  import: number;
  total: number;
}

export type SalesTotals = Record<Currency, SalesByType>;

export interface ReportCounts {
  retailOrders: number;
  wholesaleOrders: number;
  importReservations: number;
  scamReports: number;
}

export interface CommissionByCurrency {
  settled: number;
  pending: number;
  bySource: Record<CommissionSource, number>;
}

export type CommissionReport = Record<Currency, CommissionByCurrency>;

/** Punto del gráfico de ventas por día (o por mes si el rango es largo). */
export interface SalesPoint {
  /** `'YYYY-MM-DD'` por día, `'YYYY-MM'` por mes. */
  date: string;
  usd: number;
  cup: number;
}

export interface ReportData {
  sales: SalesTotals;
  counts: ReportCounts;
  commissions: CommissionReport;
  byDay: SalesPoint[];
  scams: Scammer[];
}

export interface ReportInput {
  orders: ReportOrder[];
  wholesaleOrders: ReportWholesaleOrder[];
  reservations: ReportReservation[];
  commissions: CommissionEntry[];
  scammers: Scammer[];
  from: Date;
  to: Date;
}

/** Máximo de puntos del gráfico; por encima se agrupa por mes. */
export const MAX_DAILY_POINTS = 400;

/** Estados de negocio que no cuentan como venta. */
function isExcludedStatus(status: string): boolean {
  return status === 'cancelled' || status === 'returned';
}

function emptyByType(): SalesByType {
  return { retail: 0, wholesaleNormal: 0, import: 0, total: 0 };
}

function emptyCommission(): CommissionByCurrency {
  return { settled: 0, pending: 0, bySource: { order: 0, wholesale: 0, import: 0 } };
}

function emptyReport(): ReportData {
  return {
    sales: { USD: emptyByType(), CUP: emptyByType() },
    counts: { retailOrders: 0, wholesaleOrders: 0, importReservations: 0, scamReports: 0 },
    commissions: { USD: emptyCommission(), CUP: emptyCommission() },
    byDay: [],
    scams: [],
  };
}

/** Fecha local `'YYYY-MM-DD'` de un timestamp ISO; undefined si es inválido. */
export function localDateKey(iso: string): string | undefined {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return undefined;
  return toLocalDate(new Date(t));
}

/** `'YYYY-MM'` local de un timestamp ISO; undefined si es inválido. */
export function localMonthKey(iso: string): string | undefined {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return undefined;
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function toLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

/** Días completos del rango (inclusivo), sin zona horaria. */
function rangeDays(from: Date, to: Date): string[] {
  const days: string[] = [];
  const start = startOfDay(from);
  const end = startOfDay(to);
  for (let d = start; d.getTime() <= end.getTime(); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    days.push(toLocalDate(d));
    if (days.length > MAX_DAILY_POINTS + 1) break;
  }
  return days;
}

/** Suma un monto al tipo de negocio de su moneda. */
function addToSales(sales: SalesTotals, currency: Currency, key: 'retail' | 'wholesaleNormal' | 'import', amount: number): void {
  sales[currency][key] += amount;
  sales[currency].total += amount;
}

/**
 * Construye el informe del rango `[from, to]` (inclusivo). Función pura:
 * no consulta nada y no convierte monedas.
 */
export function buildReport(input: ReportInput): ReportData {
  if (input.from.getTime() > input.to.getTime()) return emptyReport();

  const report = emptyReport();
  const { fromIso, toIso } = toIsoRange(input.from, input.to);
  const fromTs = Date.parse(fromIso);
  const toTs = Date.parse(toIso);
  const salesByDate = new Map<string, SalesPoint>();

  const useMonths = rangeDays(input.from, input.to).length > MAX_DAILY_POINTS;
  const dayKeys = useMonths ? [] : rangeDays(input.from, input.to);
  for (const key of dayKeys) salesByDate.set(key, { date: key, usd: 0, cup: 0 });

  const bucket = (iso: string, currency: Currency, amount: number): void => {
    const key = useMonths ? localMonthKey(iso) : localDateKey(iso);
    if (!key) return;
    const point = salesByDate.get(key) ?? { date: key, usd: 0, cup: 0 };
    if (currency === 'CUP') point.cup += amount;
    else point.usd += amount;
    salesByDate.set(key, point);
  };

  for (const order of input.orders) {
    report.counts.retailOrders += 1;
    if (isExcludedStatus(order.status)) continue;
    addToSales(report.sales, 'USD', 'retail', order.total);
    bucket(order.createdAt, 'USD', order.total);
  }

  for (const order of input.wholesaleOrders) {
    report.counts.wholesaleOrders += 1;
    if (isExcludedStatus(order.status)) continue;
    addToSales(report.sales, order.currency, 'wholesaleNormal', order.total);
    bucket(order.createdAt, order.currency, order.total);
  }

  for (const reservation of input.reservations) {
    report.counts.importReservations += 1;
    if (reservation.status === 'cancelled') continue;
    addToSales(report.sales, reservation.currency, 'import', reservation.total);
    bucket(reservation.createdAt, reservation.currency, reservation.total);
  }

  for (const currency of ['USD', 'CUP'] as Currency[]) {
    const byType = report.sales[currency];
    byType.retail = roundMoney(byType.retail);
    byType.wholesaleNormal = roundMoney(byType.wholesaleNormal);
    byType.import = roundMoney(byType.import);
    byType.total = roundMoney(byType.retail + byType.wholesaleNormal + byType.import);
  }

  for (const entry of input.commissions) {
    if (isCommissionExcluded(entry)) continue;
    const totals = report.commissions[entry.currency];
    if (entry.status === 'settled') {
      const ts = entry.settledAt ? Date.parse(entry.settledAt) : Number.NaN;
      if (Number.isNaN(ts) || ts < fromTs || ts > toTs) continue;
      totals.settled += entry.amount;
      totals.bySource[entry.source] += entry.amount;
    } else {
      const ts = Date.parse(entry.createdAt);
      if (Number.isNaN(ts) || ts < fromTs || ts > toTs) continue;
      totals.pending += entry.amount;
    }
  }

  for (const currency of ['USD', 'CUP'] as Currency[]) {
    const totals = report.commissions[currency];
    totals.settled = roundMoney(totals.settled);
    totals.pending = roundMoney(totals.pending);
    for (const source of ['order', 'wholesale', 'import'] as CommissionSource[]) {
      totals.bySource[source] = roundMoney(totals.bySource[source]);
    }
  }

  report.byDay = [...salesByDate.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((p) => ({ date: p.date, usd: roundMoney(p.usd), cup: roundMoney(p.cup) }));

  const { fromDate, toDate } = toExpenseDateRange(input.from, input.to);
  report.scams = input.scammers
    .filter((s) => s.reportedAt >= fromDate && s.reportedAt <= toDate)
    .sort((a, b) => b.reportedAt.localeCompare(a.reportedAt));
  report.counts.scamReports = report.scams.length;

  return report;
}

/** Reexporta el fin del día para que la pantalla valide el mismo rango. */
export { endOfDay };
