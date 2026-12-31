import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, NgClass } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ArrowLeft } from '@primeicons/angular/arrow-left';
import { CalendarClock } from '@primeicons/angular/calendar-clock';
import { roundMoney } from '../../core/commission';
import type { FollowUpInput } from '../../core/follow-up';
import type { OrderStatus, OrderWithItems } from '../../core/models/order.model';
import { ORDER_FLOW, ORDER_STATUS_LABELS, canTransition } from '../../core/order-state';
import { LoadingService } from '../../shared/ui/loading';
import { ModalService } from '../../shared/ui/modal';
import { confirmAction, showToast } from '../../shared/ui/swal';
import { ChannelsService } from '../catalog/channels.service';
import {
  FollowUpFormDialogComponent,
  type FollowUpFormData,
} from '../follow-ups/follow-up-form-dialog.component';
import { FollowUpService } from '../follow-ups/follow-up.service';
import { OrderService } from './order.service';

/**
 * Detalle de pedido: datos, items con snapshots, totales y acciones de
 * transición de estado (solo las válidas según ORDER_TRANSITIONS).
 *
 * NOTA: no existe tabla de historial de estados en el schema; se muestra
 * el flujo actual marcado. `updated_at` refleja la última transición.
 */
@Component({
  selector: 'app-order-detail',
  imports: [DatePipe, NgClass, RouterLink, ArrowLeft, CalendarClock],
  templateUrl: './order-detail.component.html',
  styleUrl: './order-detail.component.scss',
})
export class OrderDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly orderService = inject(OrderService);
  private readonly channelsService = inject(ChannelsService);
  private readonly modal = inject(ModalService);
  private readonly globalLoading = inject(LoadingService);
  private readonly followUpService = inject(FollowUpService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly transitioning = signal(false);
  readonly order = signal<OrderWithItems | null>(null);
  private readonly channelName = signal<string | null>(null);

  readonly statusLabels = ORDER_STATUS_LABELS;
  readonly flow = ORDER_FLOW;

  /** Transiciones válidas desde el estado actual (incluye cancel/return). */
  readonly availableTransitions = computed<OrderStatus[]>(() => {
    const o = this.order();
    if (!o) return [];
    return (Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).filter((s) =>
      canTransition(o.status, s),
    );
  });

  /** Índice del estado actual dentro del flujo feliz (-1 si terminal). */
  readonly currentFlowIndex = computed(() => {
    const o = this.order();
    return o ? ORDER_FLOW.indexOf(o.status) : -1;
  });

  readonly itemColumns = ['product', 'quantity', 'unitPrice', 'commission', 'lineTotal'];

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('Pedido no encontrado.');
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
        this.errorMessage.set('Pedido no encontrado.');
        return;
      }
      this.order.set(order);
      await this.loadChannel(order.channelId);
    } catch {
      this.errorMessage.set('No se pudo cargar el pedido.');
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

  money(value: number): string {
    return `$${value.toFixed(2)}`;
  }

  lineTotal(item: { unitPrice: number; quantity: number }): number {
    return roundMoney(item.unitPrice * item.quantity);
  }

  /**
   * Abre un seguimiento nuevo de postventa precargado con el cliente, el
   * teléfono y lo que compró en este pedido.
   */
  crearSeguimiento(): void {
    const o = this.order();
    if (!o) return;
    const ref = this.modal.open<FollowUpFormData, FollowUpInput>(FollowUpFormDialogComponent, {
      data: {
        followUp: null,
        prefill: {
          customerId: o.customerId,
          orderId: o.id,
          customerName: o.customerName,
          phone: o.customerPhone,
          kind: 'postventa',
          subject: o.items.map((item) => item.productName).join(', ') || undefined,
        },
      },
      header: 'Nuevo seguimiento',
      width: '560px',
    });
    ref.onClose.subscribe(async (input) => {
      if (!input) return;
      await this.globalLoading.run(async () => {
        try {
          await this.followUpService.create(input);
          showToast('success', 'Seguimiento creado', 3000);
        } catch {
          showToast('error', 'No se pudo guardar el seguimiento', 4000);
        }
      });
    });
  }

  async transition(to: OrderStatus): Promise<void> {
    const order = this.order();
    if (!order || this.transitioning()) return;
    const label = ORDER_STATUS_LABELS[to];
    const verb = to === 'cancelled' ? 'cancelar' : to === 'returned' ? 'marcar como devuelto' : `marcar como "${label}"`;
    const confirmed = await confirmAction({
      title: 'Cambiar estado del pedido',
      text: `¿Confirmas ${verb} el pedido?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirmed) return;

    this.transitioning.set(true);
    try {
      const updated = await this.orderService.updateStatus(order.id, to);
      showToast('success', `Pedido: ${label}`, 3000);
      await this.load(updated.id);
    } catch {
      showToast('error', 'No se pudo cambiar el estado del pedido', 4000);
    } finally {
      this.transitioning.set(false);
    }
  }
}
