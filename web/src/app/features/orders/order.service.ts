import { Injectable } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import { calculateLineCommission } from '../../core/commission';
import { canTransition } from '../../core/order-state';
import { normalizeOrderVales } from '../../core/vale';
import {
  computeOrderTotals,
  mapOrder,
  mapOrderItem,
  type Order,
  type OrderInput,
  type OrderItem,
  type OrderItemInput,
  type OrderItemRow,
  type OrderItemWriteRow,
  type OrderRow,
  type OrderStatus,
  type OrderWithItems,
  type OrderWriteRow,
} from '../../core/models/order.model';

/**
 * Capa de datos de pedidos.
 *
 * LIMITACIÓN CONOCIDA: Supabase/PostgREST no soporta transacciones
 * multi-statement desde el cliente. `create` inserta order → items →
 * commissions en secuencia; si falla a mitad queda un pedido parcial que
 * debe revisarse manualmente (se loguea en consola). Con un solo usuario
 * el riesgo es bajo.
 */
@Injectable({ providedIn: 'root' })
export class OrderService {
  private readonly orders = () => supabase.from('orders');
  private readonly items = () => supabase.from('order_items');
  private readonly commissions = () => supabase.from('commissions');

  /** Lista pedidos ordenados por fecha desc; `status` filtra si se indica. */
  async list(status?: OrderStatus): Promise<Order[]> {
    let query = this.orders().select('*').order('created_at', { ascending: false });
    if (status) query = query.eq('status', status);
    const { data, error } = await query;
    if (error) throw error;
    return ((data ?? []) as OrderRow[]).map(mapOrder);
  }

  /** Pedido con sus items ordenados por creación. */
  async get(id: string): Promise<OrderWithItems | null> {
    const { data: orderRow, error: orderError } = await this.orders()
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (orderError) throw orderError;
    if (!orderRow) return null;

    const { data: itemRows, error: itemsError } = await this.items()
      .select('*')
      .eq('order_id', id)
      .order('created_at', { ascending: true });
    if (itemsError) throw itemsError;

    return {
      ...mapOrder(orderRow as OrderRow),
      items: ((itemRows ?? []) as OrderItemRow[]).map(mapOrderItem),
    };
  }

  /**
   * Crea un pedido en estado `pending` junto con sus items y una fila de
   * comisión `pending` por item. Ver limitación de atomicidad en la clase.
   */
  async create(input: OrderInput): Promise<Order> {
    if (input.items.length === 0) {
      throw new Error('El pedido debe tener al menos un item');
    }

    const lines = input.items.map((item) => ({
      ...item,
      commissionAmount: calculateLineCommission(item, item.unitPrice, item.quantity),
    }));
    const totals = computeOrderTotals(lines);

    const orderPayload: OrderWriteRow = {
      customer_id: input.customerId ?? null,
      customer_name: input.customerName,
      customer_phone: input.customerPhone?.trim() || null,
      channel_id: input.channelId ?? null,
      notes: input.notes ?? null,
      vales: normalizeOrderVales(input.vales),
      status: 'pending',
      subtotal: totals.subtotal,
      commission_total: totals.commissionTotal,
      total: totals.total,
    };
    const { data: orderRow, error: orderError } = await this.orders()
      .insert(orderPayload)
      .select('*')
      .single();
    if (orderError) throw orderError;
    const order = orderRow as OrderRow;

    const itemPayloads: OrderItemWriteRow[] = lines.map((l) => ({
      order_id: order.id,
      product_id: l.productId ?? null,
      product_name: l.productName,
      unit_price: l.unitPrice,
      quantity: l.quantity,
      commission_amount: l.commissionAmount,
    }));
    const { data: insertedItems, error: itemsError } = await this.items()
      .insert(itemPayloads)
      .select('*');
    if (itemsError) {
      console.error('Pedido creado sin items (fallo parcial):', order.id, itemsError);
      throw itemsError;
    }

    const commissionRows = ((insertedItems ?? []) as OrderItemRow[]).map((row) => ({
      order_id: order.id,
      order_item_id: row.id,
      amount: Number(row.commission_amount),
      status: 'pending' as const,
    }));
    if (commissionRows.length > 0) {
      const { error: commError } = await this.commissions().insert(commissionRows);
      if (commError) {
        console.error(
          'Pedido e items creados sin comisiones (fallo parcial):',
          order.id,
          commError,
        );
        throw commError;
      }
    }

    return mapOrder(order);
  }

  /**
   * Transiciona el estado del pedido validando ORDER_TRANSITIONS.
   * No toca comisiones: las de pedidos cancelled/returned se excluyen de
   * las sumas vía join con orders (Task 6).
   */
  async updateStatus(id: string, status: OrderStatus): Promise<Order> {
    const current = await this.get(id);
    if (!current) throw new Error('Pedido no encontrado');
    if (!canTransition(current.status, status)) {
      throw new Error(
        `Transición inválida: ${current.status} → ${status}`,
      );
    }
    const { data, error } = await this.orders()
      .update({ status })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    return mapOrder(data as OrderRow);
  }

  /**
   * Agrega un item al pedido, crea su comisión `pending` y recalcula totales.
   */
  async addItem(orderId: string, input: OrderItemInput): Promise<OrderItem> {
    const commissionAmount = calculateLineCommission(
      input,
      input.unitPrice,
      input.quantity,
    );
    const payload: OrderItemWriteRow = {
      order_id: orderId,
      product_id: input.productId ?? null,
      product_name: input.productName,
      unit_price: input.unitPrice,
      quantity: input.quantity,
      commission_amount: commissionAmount,
    };
    const { data: row, error } = await this.items()
      .insert(payload)
      .select('*')
      .single();
    if (error) throw error;

    const item = mapOrderItem(row as OrderItemRow);
    const { error: commError } = await this.commissions().insert({
      order_id: orderId,
      order_item_id: item.id,
      amount: commissionAmount,
      status: 'pending',
    });
    if (commError) {
      console.error('Item creado sin comisión (fallo parcial):', item.id, commError);
      throw commError;
    }

    await this.recalcTotals(orderId);
    return item;
  }

  /**
   * Reemplaza los datos de un item (snapshot de producto, precio, cantidad)
   * y recalcula `commission_amount`. Una comisión `settled` es histórica:
   * si el cambio alteraría `commission_amount`, la edición se rechaza para
   * no divergir de `commissions.amount` (liquidada). Si el monto no cambia,
   * la fila `pending` en `commissions` se actualiza y la `settled` no se
   * toca. Eliminar el item elimina su comisión en cascada.
   */
  async updateItem(
    orderId: string,
    itemId: string,
    input: OrderItemInput,
  ): Promise<OrderItem> {
    const commissionAmount = calculateLineCommission(
      input,
      input.unitPrice,
      input.quantity,
    );

    const { data: currentRow, error: currentError } = await this.items()
      .select('commission_amount')
      .eq('id', itemId)
      .eq('order_id', orderId)
      .maybeSingle();
    if (currentError) throw currentError;
    if (!currentRow) throw new Error('Item no encontrado');

    const { data: settledRows, error: settledError } = await this.commissions()
      .select('id')
      .eq('order_item_id', itemId)
      .eq('status', 'settled');
    if (settledError) throw settledError;
    if (
      (settledRows?.length ?? 0) > 0 &&
      Number((currentRow as OrderItemRow).commission_amount) !== commissionAmount
    ) {
      throw new Error(
        'No se puede modificar la comisión de un item con comisión liquidada',
      );
    }

    const payload: OrderItemWriteRow = {
      product_id: input.productId ?? null,
      product_name: input.productName,
      unit_price: input.unitPrice,
      quantity: input.quantity,
      commission_amount: commissionAmount,
    };
    const { data: row, error } = await this.items()
      .update(payload)
      .eq('id', itemId)
      .eq('order_id', orderId)
      .select('*')
      .single();
    if (error) throw error;

    // Solo comisiones pendientes: settled es histórico, no se modifica.
    const { error: commError } = await this.commissions()
      .update({ amount: commissionAmount })
      .eq('order_item_id', itemId)
      .eq('status', 'pending');
    if (commError) {
      console.error('No se pudo actualizar la comisión pendiente:', itemId, commError);
      throw commError;
    }

    await this.recalcTotals(orderId);
    return mapOrderItem(row as OrderItemRow);
  }

  /**
   * Elimina un item; su fila en `commissions` cae por
   * `on delete cascade`. Luego recalcula los totales del pedido.
   */
  async removeItem(orderId: string, itemId: string): Promise<void> {
    const { error } = await this.items()
      .delete()
      .eq('id', itemId)
      .eq('order_id', orderId);
    if (error) throw error;
    await this.recalcTotals(orderId);
  }

  /** Recalcula subtotal/commission_total/total desde los items actuales. */
  private async recalcTotals(orderId: string): Promise<void> {
    const { data: rows, error } = await this.items()
      .select('*')
      .eq('order_id', orderId);
    if (error) throw error;
    const totals = computeOrderTotals(
      ((rows ?? []) as OrderItemRow[]).map(mapOrderItem),
    );
    const { error: updateError } = await this.orders()
      .update({
        subtotal: totals.subtotal,
        commission_total: totals.commissionTotal,
        total: totals.total,
      })
      .eq('id', orderId);
    if (updateError) throw updateError;
  }
}
