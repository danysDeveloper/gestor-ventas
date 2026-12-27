import { Injectable } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import {
  isCommissionExcluded,
  mapCommissionEntry,
  type CommissionEntry,
  type CommissionJoinRow,
  type CommissionStatus,
} from '../../core/models/commission.model';

export interface CommissionFilter {
  status?: CommissionStatus;
  /** ISO timestamp: commissions.created_at >= from. */
  from?: string;
  /** ISO timestamp: commissions.created_at <= to. */
  to?: string;
}

/**
 * Capa de datos de comisiones (liquidación manual).
 *
 * `list` joinea los tres orígenes (pedidos, ventas mayoristas,
 * reservas de importación) y excluye las comisiones de negocios
 * cancelados/devueltos/canceladas (las filas existen, pero no son
 * cobrables). La liquidación es manual: `settle`/`unsettle` solo
 * cambian status/settled_at.
 */
@Injectable({ providedIn: 'root' })
export class CommissionService {
  private readonly table = () => supabase.from('commissions');

  /**
   * Lista comisiones con datos del negocio de origen e ítem,
   * ordenadas por creación desc. Los embeds son LEFT JOIN para no descartar
   * orígenes con `order_id` nulo; los negocios cancelados/devueltos se
   * excluyen en cliente con `isCommissionExcluded`.
   */
  async list(filter: CommissionFilter = {}): Promise<CommissionEntry[]> {
    let query = this.table()
      .select(
        '*, order:orders(*), wholesale_order:wholesale_orders(*), reservation:import_reservations(*), item:order_items(product_name), wholesale_item:wholesale_order_items(offer_name)',
      )
      .order('created_at', { ascending: false });
    if (filter.status) query = query.eq('status', filter.status);
    if (filter.from) query = query.gte('created_at', filter.from);
    if (filter.to) query = query.lte('created_at', filter.to);

    const { data, error } = await query;
    if (error) throw error;
    return ((data ?? []) as CommissionJoinRow[])
      .map(mapCommissionEntry)
      .filter((entry) => !isCommissionExcluded(entry));
  }

  /** Marca las comisiones dadas como cobradas (settled_at = now). */
  async settle(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const { error } = await this.table()
      .update({ status: 'settled', settled_at: new Date().toISOString() })
      .in('id', ids)
      .eq('status', 'pending');
    if (error) throw error;
  }

  /** Revierte comisiones cobradas a pending y limpia settled_at. */
  async unsettle(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const { error } = await this.table()
      .update({ status: 'pending', settled_at: null })
      .in('id', ids)
      .eq('status', 'settled');
    if (error) throw error;
  }
}
