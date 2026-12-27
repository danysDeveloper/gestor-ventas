import { Injectable } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import { canTransition } from '../../core/order-state';
import { computeWholesaleLine } from '../../core/wholesale';
import { roundMoney } from '../../core/commission';
import { WholesaleOfferService } from './wholesale-offer.service';
import type { WholesaleOffer } from '../../core/models/wholesale.model';
import type { WholesaleLineCalc } from '../../core/wholesale';
import {
  mapWholesaleOrder,
  mapWholesaleOrderItem,
  type WholesaleOrder,
  type WholesaleOrderInput,
  type WholesaleOrderItemInput,
  type WholesaleOrderItemRow,
  type WholesaleOrderRow,
  type WholesaleOrderWithItems,
} from '../../core/models/wholesale.model';
import type { OrderStatus } from '../../core/models/order.model';

/**
 * Capa de datos de ventas mayoristas normales.
 *
 * LIMITACIÓN CONOCIDA: igual que `OrderService`, los inserts no son
 * transaccionales; si falla a mitad queda una venta parcial que debe
 * revisarse manualmente (se loguea en consola).
 */
@Injectable({ providedIn: 'root' })
export class WholesaleOrderService {
  constructor(private readonly offers: WholesaleOfferService) {}

  private readonly orders = () => supabase.from('wholesale_orders');
  private readonly items = () => supabase.from('wholesale_order_items');
  private readonly commissions = () => supabase.from('commissions');

  /** Ventas ordenadas por fecha desc; `status` filtra si se indica. */
  async list(status?: OrderStatus): Promise<WholesaleOrder[]> {
    let query = this.orders().select('*').order('created_at', { ascending: false });
    if (status) query = query.eq('status', status);
    const { data, error } = await query;
    if (error) throw error;
    return ((data ?? []) as WholesaleOrderRow[]).map(mapWholesaleOrder);
  }

  /** Venta con sus items ordenados por creación. */
  async get(id: string): Promise<WholesaleOrderWithItems | null> {
    const { data: orderRow, error: orderError } = await this.orders()
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (orderError) throw orderError;
    if (!orderRow) return null;

    const { data: itemRows, error: itemsError } = await this.items()
      .select('*')
      .eq('wholesale_order_id', id)
      .order('created_at', { ascending: true });
    if (itemsError) throw itemsError;

    return {
      ...mapWholesaleOrder(orderRow as WholesaleOrderRow),
      items: ((itemRows ?? []) as WholesaleOrderItemRow[]).map(mapWholesaleOrderItem),
    };
  }

  /**
   * Crea una venta mayorista (estado inicial `pending`) con sus items y
   * una fila de comisión `pending` por ítem (origen `wholesale`). Los
   * ítems guardan snapshots de la oferta. Ver limitación de atomicidad.
   */
  async create(input: WholesaleOrderInput): Promise<WholesaleOrder> {
    if (!input.items || input.items.length === 0) {
      throw new Error('La venta debe tener al menos un item');
    }

    // Valida cada ítem contra su oferta y calcula la línea.
    const lines: { item: WholesaleOrderItemInput; offer: WholesaleOffer; calc: WholesaleLineCalc }[] = [];
    for (const item of input.items) {
      const offer = await this.offers.get(item.offerId);
      if (!offer) throw new Error('Oferta no encontrada');
      if (offer.kind !== 'normal') throw new Error('La oferta no es de tipo normal');
      if (offer.status !== 'active') throw new Error('La oferta no está activa');
      if (offer.deletedAt) throw new Error('La oferta está eliminada');
      const calc = computeWholesaleLine(offer, item.quantityPackages, input.currency);
      lines.push({ item, offer, calc });
    }

    const subtotal = roundMoney(
      lines.reduce((sum, l) => sum + l.calc.subtotal, 0),
    );
    // total = subtotal: el cliente paga el precio público; la comisión es
    // nuestra parte, no se suma al cobro.
    const total = subtotal;

    const orderPayload: Record<string, unknown> = {
      customer_id: input.customerId ?? null,
      customer_name: input.customerName,
      customer_phone: input.customerPhone?.trim() || null,
      channel_id: input.channelId ?? null,
      currency: input.currency,
      status: 'pending',
      notes: input.notes ?? null,
      subtotal,
      total,
    };
    const { data: orderRow, error: orderError } = await this.orders()
      .insert(orderPayload)
      .select('*')
      .single();
    if (orderError) throw orderError;
    if (!orderRow) throw new Error('No se pudo crear la venta');
    const order = orderRow as WholesaleOrderRow;

    const itemPayloads = lines.map(({ item, offer, calc }) => ({
      wholesale_order_id: order.id,
      offer_id: item.offerId,
      offer_name: offer.name,
      supplier_id: offer.supplierId,
      supplier_name: offer.supplierName ?? null,
      package_unit: offer.packageUnit,
      units_per_package: offer.unitsPerPackage,
      base_unit: offer.baseUnit,
      quantity_packages: item.quantityPackages,
      unit_base_price: calc.unitBasePrice,
      subtotal: calc.subtotal,
      commission_amount: calc.commissionAmount,
      commission_currency: calc.commissionCurrency,
    }));
    const { data: insertedItems, error: itemsError } = await this.items()
      .insert(itemPayloads)
      .select('*');
    if (itemsError) {
      console.error('Venta creada sin items (fallo parcial):', order.id, itemsError);
      throw itemsError;
    }
    const itemRows = ((insertedItems ?? []) as WholesaleOrderItemRow[]);
    if (itemRows.length !== itemPayloads.length) {
      throw new Error('La venta quedó sin items (fallo parcial)');
    }

    // Una comisión `pending` por ítem, origen `wholesale`.
    const commissionRows = lines.map((l, i) => ({
      source: 'wholesale' as const,
      wholesale_order_id: order.id,
      wholesale_order_item_id: itemRows[i]?.id ?? null,
      amount: l.calc.commissionAmount,
      currency: l.calc.commissionCurrency,
      status: 'pending' as const,
    }));
    if (commissionRows.length > 0) {
      const { error: commError } = await this.commissions().insert(commissionRows);
      if (commError) {
        console.error(
          'Venta e items creados sin comisiones (fallo parcial):',
          order.id,
          commError,
        );
        throw commError;
      }
    }

    return mapWholesaleOrder(order);
  }

  /**
   * Transiciona el estado de la venta validando ORDER_TRANSITIONS.
   * No toca comisiones.
   */
  async updateStatus(id: string, status: OrderStatus): Promise<WholesaleOrder> {
    const current = await this.get(id);
    if (!current) throw new Error('Venta no encontrada');
    if (!canTransition(current.status, status)) {
      throw new Error(`Transición inválida: ${current.status} → ${status}`);
    }
    const { data, error } = await this.orders()
      .update({ status })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    if (!data) throw new Error('Venta no encontrada');
    return mapWholesaleOrder(data as WholesaleOrderRow);
  }
}
