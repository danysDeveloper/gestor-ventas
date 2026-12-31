import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, NgClass } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Eye } from '@primeicons/angular/eye';
import { Plus } from '@primeicons/angular/plus';
import type { Channel } from '../../../core/models/channel.model';
import type { OrderStatus } from '../../../core/models/order.model';
import type {
  WholesaleOrder,
  WholesaleOrderInput,
} from '../../../core/models/wholesale.model';
import { formatMoney, type Currency } from '../../../core/money';
import { ORDER_STATUS_LABELS } from '../../../core/order-state';
import { LoadingService } from '../../../shared/ui/loading';
import { ModalService } from '../../../shared/ui/modal';
import { showToast } from '../../../shared/ui/swal';
import { ChannelsService } from '../../catalog/channels.service';
import { WholesaleOrderService } from '../wholesale-order.service';
import { WholesaleOrderFormDialogComponent } from './wholesale-order-form-dialog.component';

const ALL_STATUSES = 'all';
type StatusFilter = OrderStatus | typeof ALL_STATUSES;

/**
 * Listado de ventas mayoristas normales con filtro de estado y alta mediante
 * diálogo. Al crear navega al detalle de la venta.
 */
@Component({
  selector: 'app-wholesale-sales',
  imports: [DatePipe, NgClass, RouterLink, Eye, Plus],
  templateUrl: './wholesale-sales.component.html',
  styleUrl: './wholesale-sales.component.scss',
})
export class WholesaleSalesComponent implements OnInit {
  private readonly orderService = inject(WholesaleOrderService);
  private readonly channelsService = inject(ChannelsService);
  private readonly modal = inject(ModalService);
  private readonly globalLoading = inject(LoadingService);
  private readonly router = inject(Router);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly statusFilter = signal<StatusFilter>(ALL_STATUSES);
  private readonly orders = signal<WholesaleOrder[]>([]);
  private readonly channels = signal<Channel[]>([]);

  readonly statusOptions: { value: StatusFilter; label: string }[] = [
    { value: ALL_STATUSES, label: 'Todos los estados' },
    ...(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((s) => ({
      value: s as StatusFilter,
      label: ORDER_STATUS_LABELS[s],
    })),
  ];

  readonly displayedColumns = ['num', 'customer', 'channel', 'status', 'total', 'date', 'actions'];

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
      this.errorMessage.set('No se pudieron cargar las ventas mayoristas.');
    } finally {
      this.loading.set(false);
    }
  }

  openCreate(): void {
    const ref = this.modal.open<undefined, WholesaleOrderInput>(
      WholesaleOrderFormDialogComponent,
      {
        header: 'Nueva venta mayorista',
        width: '760px',
      },
    );
    ref.onClose.subscribe((input) => {
      if (!input) return;
      void this.createFromInput(input);
    });
  }

  /** Crea la venta y navega al detalle; toast de error si falla. */
  async createFromInput(input: WholesaleOrderInput): Promise<void> {
    await this.globalLoading.run(async () => {
      try {
        const order = await this.orderService.create(input);
        showToast('success', 'Venta mayorista creada', 3000);
        await this.router.navigate(['/wholesale/sales', order.id]);
      } catch {
        showToast('error', 'No se pudo crear la venta mayorista', 4000);
      }
    });
  }

  channelName(order: WholesaleOrder): string {
    return this.channels().find((c) => c.id === order.channelId)?.name ?? '—';
  }

  statusLabel(status: OrderStatus): string {
    return ORDER_STATUS_LABELS[status];
  }

  money(value: number, currency: Currency): string {
    return formatMoney(value, currency);
  }
}
