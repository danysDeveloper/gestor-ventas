import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, NgClass } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ArrowLeft } from '@primeicons/angular/arrow-left';
import { roundMoney } from '../../../core/commission';
import type { OrderStatus } from '../../../core/models/order.model';
import type {
  WholesaleOrderItem,
  WholesaleOrderWithItems,
} from '../../../core/models/wholesale.model';
import { formatMoney, type Currency } from '../../../core/money';
import {
  ORDER_FLOW,
  ORDER_STATUS_LABELS,
  ORDER_TRANSITIONS,
  canTransition,
} from '../../../core/order-state';
import { confirmAction, showToast } from '../../../shared/ui/swal';
import { ChannelsService } from '../../catalog/channels.service';
import { WholesaleOrderService } from '../wholesale-order.service';

/**
 * Detalle de venta mayorista: cabecera, flujo y transiciones válidas
 * (ORDER_TRANSITIONS/canTransition), ítems con snapshots y comisiones
 * totales agrupadas por moneda. Los ítems no se editan tras crear la venta.
 */
@Component({
  selector: 'app-wholesale-order-detail',
  imports: [DatePipe, NgClass, RouterLink, ArrowLeft],
  templateUrl: './wholesale-order-detail.component.html',
  styleUrl: './wholesale-order-detail.component.scss',
})
export class WholesaleOrderDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly orderService = inject(WholesaleOrderService);
  private readonly channelsService = inject(ChannelsService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly transitioning = signal(false);
  readonly order = signal<WholesaleOrderWithItems | null>(null);
  private readonly channelName = signal<string | null>(null);

  readonly statusLabels = ORDER_STATUS_LABELS;
  readonly flow = ORDER_FLOW;

  /** Transiciones válidas desde el estado actual según ORDER_TRANSITIONS. */
  readonly availableTransitions = computed<OrderStatus[]>(() => {
    const o = this.order();
    if (!o) return [];
    const transitions = ORDER_TRANSITIONS[o.status] ?? [];
    return transitions.filter((s) => canTransition(o.status, s));
  });

  /** Índice del estado actual dentro del flujo feliz (-1 si terminal). */
  readonly currentFlowIndex = computed(() => {
    const o = this.order();
    return o ? ORDER_FLOW.indexOf(o.status) : -1;
  });

  /** Comisiones de los ítems agrupadas por moneda (USD primero, luego CUP). */
  readonly commissionTotals = computed<{ currency: Currency; amount: number }[]>(() => {
    const o = this.order();
    if (!o) return [];
    const totals = new Map<Currency, number>();
    for (const item of o.items) {
      const c = item.commissionCurrency;
      totals.set(c, (totals.get(c) ?? 0) + item.commissionAmount);
    }
    return (['USD', 'CUP'] as Currency[])
      .filter((c) => totals.has(c))
      .map((c) => ({ currency: c, amount: roundMoney(totals.get(c) ?? 0) }));
  });

  readonly itemColumns = [
    'offer',
    'supplier',
    'package',
    'packages',
    'units',
    'unitPrice',
    'subtotal',
    'commission',
  ];

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('Venta mayorista no encontrada.');
      this.loading.set(false);
      return;
    }
    void this.load(id);
  }

  async load(id: string): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const order = await this.orderService.get(id);
      if (!order) {
        this.errorMessage.set('Venta mayorista no encontrada.');
        return;
      }
      this.order.set(order);
      await this.loadChannel(order.channelId);
    } catch {
      this.errorMessage.set('No se pudo cargar la venta mayorista.');
    } finally {
      this.loading.set(false);
    }
  }

  private async loadChannel(channelId?: string): Promise<void> {
    if (!channelId) {
      this.channelName.set(null);
      return;
    }
    try {
      const channels = await this.channelsService.list();
      this.channelName.set(channels.find((c) => c.id === channelId)?.name ?? null);
    } catch {
      this.channelName.set(null);
    }
  }

  channel(): string | null {
    return this.channelName();
  }

  money(value: number, currency: Currency): string {
    return formatMoney(value, currency);
  }

  /** Unidades base totales de un ítem: empaques × unidades por empaque. */
  unitsTotal(item: WholesaleOrderItem): number {
    return item.quantityPackages * item.unitsPerPackage;
  }

  async transition(to: OrderStatus): Promise<void> {
    const order = this.order();
    if (!order || this.transitioning()) return;
    const label = ORDER_STATUS_LABELS[to];
    const verb =
      to === 'cancelled'
        ? 'cancelar'
        : to === 'returned'
          ? 'marcar como devuelta'
          : `marcar como "${label}"`;
    const confirmed = await confirmAction({
      title: 'Cambiar estado de la venta mayorista',
      text: `¿Confirmas ${verb} la venta mayorista?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirmed) return;

    this.transitioning.set(true);
    try {
      const updated = await this.orderService.updateStatus(order.id, to);
      showToast('success', `Venta mayorista: ${label}`, 3000);
      await this.load(updated.id);
    } catch {
      showToast('error', 'No se pudo cambiar el estado de la venta mayorista', 4000);
    } finally {
      this.transitioning.set(false);
    }
  }
}
