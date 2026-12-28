import { Injectable } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import { toIsoRange } from '../../core/finance';
import {
  buildReport,
  type ReportData,
  type ReportOrder,
  type ReportReservation,
  type ReportWholesaleOrder,
} from '../../core/reports';
import type { Currency } from '../../core/money';
import type { OrderStatus } from '../../core/models/order.model';
import type { ImportReservationStatus } from '../../core/models/wholesale.model';
import { CommissionService } from '../commissions/commission.service';
import { ScammerService } from '../scammers/scammer.service';

interface OrderLiteRow {
  id: string;
  status: OrderStatus;
  total: number | string;
  created_at: string;
}

interface WholesaleLiteRow {
  id: string;
  status: OrderStatus;
  currency: Currency;
  total: number | string;
  created_at: string;
}

interface ReservationLiteRow {
  id: string;
  status: ImportReservationStatus;
  currency: Currency;
  total: number | string;
  created_at: string;
}

/**
 * Capa de datos del informe general: lee los negocios del rango (pedidos,
 * ventas mayoristas y reservas de importación) y delega el cálculo en la
 * función pura `buildReport`. No escribe nada ni convierte monedas.
 */
@Injectable({ providedIn: 'root' })
export class ReportsService {
  constructor(
    private readonly commissionService: CommissionService,
    private readonly scammerService: ScammerService,
  ) {}

  /** Informe del rango inclusivo [from, to]. */
  async report(from: Date, to: Date): Promise<ReportData> {
    const { fromIso, toIso } = toIsoRange(from, to);

    const [ordersRes, wholesaleRes, reservationsRes, commissions, scammers] = await Promise.all([
      supabase
        .from('orders')
        .select('id, status, total, created_at')
        .gte('created_at', fromIso)
        .lte('created_at', toIso),
      supabase
        .from('wholesale_orders')
        .select('id, status, currency, total, created_at')
        .gte('created_at', fromIso)
        .lte('created_at', toIso),
      supabase
        .from('import_reservations')
        .select('id, status, currency, total, created_at')
        .gte('created_at', fromIso)
        .lte('created_at', toIso),
      this.commissionService.list(),
      this.scammerService.list(),
    ]);

    if (ordersRes.error) throw new Error(ordersRes.error.message);
    if (wholesaleRes.error) throw new Error(wholesaleRes.error.message);
    if (reservationsRes.error) throw new Error(reservationsRes.error.message);

    const orders: ReportOrder[] = ((ordersRes.data ?? []) as OrderLiteRow[]).map((row) => ({
      id: row.id,
      status: row.status,
      total: Number(row.total),
      createdAt: row.created_at,
    }));

    const wholesaleOrders: ReportWholesaleOrder[] = (
      (wholesaleRes.data ?? []) as WholesaleLiteRow[]
    ).map((row) => ({
      id: row.id,
      status: row.status,
      currency: row.currency === 'CUP' ? 'CUP' : 'USD',
      total: Number(row.total),
      createdAt: row.created_at,
    }));

    const reservations: ReportReservation[] = (
      (reservationsRes.data ?? []) as ReservationLiteRow[]
    ).map((row) => ({
      id: row.id,
      status: row.status,
      currency: row.currency === 'CUP' ? 'CUP' : 'USD',
      total: Number(row.total),
      createdAt: row.created_at,
    }));

    return buildReport({
      orders,
      wholesaleOrders,
      reservations,
      commissions,
      scammers,
      from,
      to,
    });
  }
}
