import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Copy } from '@primeicons/angular/copy';
import { Eye } from '@primeicons/angular/eye';
import { Plus } from '@primeicons/angular/plus';
import type { Channel } from '../../core/models/channel.model';
import type { Order, OrderInput, OrderStatus } from '../../core/models/order.model';
import { ORDER_STATUS_LABELS } from '../../core/order-state';
import { LoadingService } from '../../shared/ui/loading';
import { ModalService } from '../../shared/ui/modal';
import { showToast } from '../../shared/ui/swal';
import { ChannelsService } from '../catalog/channels.service';
import { OrderService } from './order.service';
import { OrderFormDialogComponent } from './order-form-dialog.component';
import { OrderValeDialogComponent } from './order-vale-dialog.component';

const ALL_STATUSES = 'all';
type StatusFilter = OrderStatus | typeof ALL_STATUSES;

@Component({
  selector: 'app-orders',
  imports: [DatePipe, NgClass, FormsModule, RouterLink, Copy, Eye, Plus],
  templateUrl: './orders.component.html',
  styleUrl: './orders.component.scss',
})
export class OrdersComponent implements OnInit {
  private readonly orderService = inject(OrderService);
  private readonly channelsService = inject(ChannelsService);
  private readonly modal = inject(ModalService);
  private readonly globalLoading = inject(LoadingService);
  private readonly router = inject(Router);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly statusFilter = signal<StatusFilter>(ALL_STATUSES);
  private readonly orders = signal<Order[]>([]);
  private readonly channels = signal<Channel[]>([]);

  readonly statusOptions: { value: StatusFilter; label: string }[] = [
    { value: ALL_STATUSES, label: 'Todos los estados' },
    ...(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((s) => ({
      value: s as StatusFilter,
      label: ORDER_STATUS_LABELS[s],
    })),
  ];

  readonly displayedColumns = [
    'num',
    'customer',
    'channel',
    'status',
    'total',
    'date',
    'actions',
  ];
  readonly filtered = computed(() => {
    const f = this.statusFilter();
    const all = this.orders();
    return f === ALL_STATUSES ? all : all.filter((o) => o.status === f);
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const [orders, channels] = await Promise.all([
        this.orderService.list(),
        this.channelsService.list(),
      ]);
      this.orders.set(orders);
      this.channels.set(channels);
    } catch {
      this.errorMessage.set('No se pudieron cargar los pedidos.');
    } finally {
      this.loading.set(false);
    }
  }

  openCreate(): void {
    const ref = this.modal.open<undefined, OrderInput>(OrderFormDialogComponent, {
      header: 'Nuevo pedido',
      width: '720px',
    });
    ref.onClose.subscribe(async (input) => {
      if (!input) return;
      await this.globalLoading.run(async () => {
        try {
          const order = await this.orderService.create(input);
          showToast('success', 'Pedido creado', 3000);
          await this.router.navigate(['/orders', order.id]);
        } catch {
          showToast('error', 'No se pudo crear el pedido', 4000);
        }
      });
    });
  }

  /** Solo los pedidos que tienen vales guardados (llenados al crearlo). */
  hasVale(order: Order): boolean {
    return order.vales.length > 0;
  }

  openVale(order: Order): void {
    this.modal.open<{ orderId: string }, unknown>(OrderValeDialogComponent, {
      data: { orderId: order.id },
      header: 'Copiar vale',
      width: '680px',
    });
  }

  channelName(order: Order): string {
    return this.channels().find((c) => c.id === order.channelId)?.name ?? '—';
  }

  statusLabel(status: OrderStatus): string {
    return ORDER_STATUS_LABELS[status];
  }

  money(value: number): string {
    return `$${value.toFixed(2)}`;
  }
}
