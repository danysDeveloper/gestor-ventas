import { Injectable } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import {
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
 * `list` joinea `orders` y `order_items` para mostrar pedido, producto y
 * estado del pedido, y excluye las comisiones de pedidos `cancelled`/
 * `returned` (las filas existen, pero no son cobrables). La liquidación es
 * manual: `settle`/`unsettle` solo cambian status/settled_at.
 */
@Injectable({ providedIn: 'root' })
export class CommissionService {
  private readonly table = () => supabase.from('commissions');

  /**
   * Lista comisiones con datos del pedido e ítem, ordenadas por creación
   * desc. Excluye pedidos cancelled/returned vía filtro en el embed.
   */
  async list(filter: CommissionFilter = {}): Promise<CommissionEntry[]> {
    // `orders!inner` + filtro sobre el embed: sin inner join el filtro solo
    // anula el embed (LEFT JOIN) y las comisiones de pedidos cancelled/
    // returned seguirían devolviéndose.
    let query = this.table()
      .select('*, order:orders!inner(*), item:order_items(product_name)')
      .not('order.status', 'in', '(cancelled,returned)')
      .order('created_at', { ascending: false });
    if (filter.status) query = query.eq('status', filter.status);
    if (filter.from) query = query.gte('created_at', filter.from);
    if (filter.to) query = query.lte('created_at', filter.to);

    const { data, error } = await query;
    if (error) throw error;
    return ((data ?? []) as CommissionJoinRow[]).map(mapCommissionEntry);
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
