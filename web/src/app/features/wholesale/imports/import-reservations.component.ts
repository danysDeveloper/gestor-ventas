import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Eye } from '@primeicons/angular/eye';
import { Plus } from '@primeicons/angular/plus';
import {
  IMPORT_RESERVATION_STATUS_LABELS,
  type ImportReservation,
  type ImportReservationInput,
  type ImportReservationStatus,
} from '../../../core/models/wholesale.model';
import { formatMoney, type Currency } from '../../../core/money';
import { formatIsoDate } from '../../../core/wholesale';
import { LoadingService } from '../../../shared/ui/loading';
import { ModalService } from '../../../shared/ui/modal';
import { showToast } from '../../../shared/ui/swal';
import { ImportReservationService } from '../import-reservation.service';
import { ImportReservationFormDialogComponent } from './import-reservation-form-dialog.component';

const ALL_STATUSES = 'all';
type StatusFilter = ImportReservationStatus | typeof ALL_STATUSES;

/** Clases de chip existentes en styles.css para cada estado de reserva. */
const STATUS_CHIP_CLASS: Record<ImportReservationStatus, string> = {
  reserved: 'order-status-pending',
  in_transit: 'order-status-shipped',
  arrived: 'order-status-sent_to_supplier',
  delivered: 'order-status-delivered',
  cancelled: 'order-status-cancelled',
};

/**
 * Listado de reservas de importación con filtro de estado y alta mediante
 * diálogo. Muestra las fechas de pago del 10% y del 90% (o «Pendiente») y
 * navega al detalle al crear una reserva.
 */
@Component({
  selector: 'app-import-reservations',
  imports: [NgClass, RouterLink, Eye, Plus],
  templateUrl: './import-reservations.component.html',
  styleUrl: './import-reservations.component.scss',
})
export class ImportReservationsComponent implements OnInit {
  private readonly reservationService = inject(ImportReservationService);
  private readonly modal = inject(ModalService);
  private readonly globalLoading = inject(LoadingService);
  private readonly router = inject(Router);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly statusFilter = signal<StatusFilter>(ALL_STATUSES);
  private readonly reservations = signal<ImportReservation[]>([]);

  readonly statusOptions: { value: StatusFilter; label: string }[] = [
    { value: ALL_STATUSES, label: 'Todos los estados' },
    ...(Object.keys(IMPORT_RESERVATION_STATUS_LABELS) as ImportReservationStatus[]).map((s) => ({
      value: s as StatusFilter,
      label: IMPORT_RESERVATION_STATUS_LABELS[s],
    })),
  ];

  readonly displayedColumns = [
    'customer',
    'offer',
    'containers',
    'currency',
    'total',
    'status',
    'reservePaid',
    'balancePaid',
    'actions',
  ];

  readonly filtered = computed(() => {
    const f = this.statusFilter();
    const all = this.reservations();
    return f === ALL_STATUSES ? all : all.filter((r) => r.status === f);
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      this.reservations.set(await this.reservationService.list());
    } catch {
      this.errorMessage.set('No se pudieron cargar las reservas de importación.');
    } finally {
      this.loading.set(false);
    }
  }

  openCreate(): void {
    const ref = this.modal.open<undefined, ImportReservationInput>(
      ImportReservationFormDialogComponent,
      {
        header: 'Nueva reserva de importación',
        width: '680px',
      },
    );
    ref.onClose.subscribe((input) => {
      if (!input) return;
      void this.createFromInput(input);
    });
  }

  /** Crea la reserva y navega al detalle; toast de error si falla. */
  async createFromInput(input: ImportReservationInput): Promise<void> {
    await this.globalLoading.run(async () => {
      try {
        const reservation = await this.reservationService.create(input);
        showToast('success', 'Reserva de importación creada', 3000);
        await this.router.navigate(['/wholesale/imports', reservation.id]);
      } catch {
        showToast('error', 'No se pudo crear la reserva de importación', 4000);
      }
    });
  }

  statusLabel(status: ImportReservationStatus): string {
    return IMPORT_RESERVATION_STATUS_LABELS[status];
  }

  statusChipClass(status: ImportReservationStatus): string {
    return STATUS_CHIP_CLASS[status] ?? '';
  }

  /** Fecha 'YYYY-MM-DD' formateada o «Pendiente» si el pago no está marcado. */
  paymentLabel(date?: string): string {
    return date ? formatIsoDate(date) : 'Pendiente';
  }

  money(value: number, currency: Currency): string {
    return formatMoney(value, currency);
  }
}
