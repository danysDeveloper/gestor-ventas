import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ArrowLeft } from '@primeicons/angular/arrow-left';
import {
  IMPORT_RESERVATION_STATUS_LABELS,
  type ImportReservation,
  type ImportReservationStatus,
} from '../../../core/models/wholesale.model';
import { formatMoney, type Currency } from '../../../core/money';
import {
  IMPORT_RESERVATION_FLOW,
  IMPORT_RESERVATION_TRANSITIONS,
  canTransitionReservation,
  formatIsoDate,
} from '../../../core/wholesale';
import {
  DateValueAccessorDirective,
  toIsoDate,
} from '../../../shared/ui/date-value-accessor.directive';
import { confirmAction, showToast } from '../../../shared/ui/swal';
import { ImportReservationService } from '../import-reservation.service';

/** Clases de chip existentes en styles.css para cada estado de reserva. */
const STATUS_CHIP_CLASS: Record<ImportReservationStatus, string> = {
  reserved: 'order-status-pending',
  in_transit: 'order-status-shipped',
  arrived: 'order-status-sent_to_supplier',
  delivered: 'order-status-delivered',
  cancelled: 'order-status-cancelled',
};

/**
 * Detalle de reserva de importación: cabecera, flujo y transiciones válidas
 * (`IMPORT_RESERVATION_TRANSITIONS`/`canTransitionReservation`), pagos 10%
 * (reserva) y 90% (saldo) con fecha o pendientes, y comisión asociada que se
 * gestiona en Comisiones. Cancelar solo está disponible en `reserved` (el
 * servicio rechaza la cancelación si la comisión ya está cobrada y su
 * mensaje se muestra al usuario).
 */
@Component({
  selector: 'app-import-reservation-detail',
  imports: [DatePipe, NgClass, FormsModule, RouterLink, ArrowLeft, DateValueAccessorDirective],
  templateUrl: './import-reservation-detail.component.html',
  styleUrl: './import-reservation-detail.component.scss',
})
export class ImportReservationDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly reservationService = inject(ImportReservationService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly transitioning = signal(false);
  readonly paying = signal(false);
  readonly reservation = signal<ImportReservation | null>(null);

  /** Fecha por defecto para marcar cada pago (hoy). */
  readonly reserveDate = signal<Date | null>(new Date());
  readonly balanceDate = signal<Date | null>(new Date());

  readonly statusLabels = IMPORT_RESERVATION_STATUS_LABELS;
  readonly flow = IMPORT_RESERVATION_FLOW;

  /** Transiciones válidas desde el estado actual. */
  readonly availableTransitions = computed<ImportReservationStatus[]>(() => {
    const r = this.reservation();
    if (!r) return [];
    return (IMPORT_RESERVATION_TRANSITIONS[r.status] ?? []).filter((s) =>
      canTransitionReservation(r.status, s),
    );
  });

  /** Índice del estado actual dentro del flujo feliz (-1 si cancelada). */
  readonly currentFlowIndex = computed(() => {
    const r = this.reservation();
    return r ? IMPORT_RESERVATION_FLOW.indexOf(r.status) : -1;
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('Reserva de importación no encontrada.');
      this.loading.set(false);
      return;
    }
    void this.load(id);
  }

  async load(id: string): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.actionError.set(null);
    try {
      const reservation = await this.reservationService.get(id);
      if (!reservation) {
        this.reservation.set(null);
        this.errorMessage.set('Reserva de importación no encontrada.');
        return;
      }
      this.reservation.set(reservation);
    } catch {
      this.errorMessage.set('No se pudo cargar la reserva de importación.');
    } finally {
      this.loading.set(false);
    }
  }

  statusChipClass(status: ImportReservationStatus): string {
    return STATUS_CHIP_CLASS[status] ?? '';
  }

  /** Etiqueta del botón de transición: «Cancelar» para la acción de cancelar. */
  transitionLabel(status: ImportReservationStatus): string {
    return status === 'cancelled' ? 'Cancelar' : IMPORT_RESERVATION_STATUS_LABELS[status];
  }

  money(value: number, currency: Currency): string {
    return formatMoney(value, currency);
  }

  /** Fecha 'YYYY-MM-DD' como 'DD/MM/YYYY'. */
  formatDate(value?: string | null): string {
    return formatIsoDate(value);
  }

  private errorText(err: unknown, fallback: string): string {
    if (err instanceof Error && err.message) return err.message;
    if (err && typeof err === 'object' && 'message' in err) {
      const message = (err as { message?: unknown }).message;
      if (typeof message === 'string' && message) return message;
    }
    return fallback;
  }

  async transition(to: ImportReservationStatus): Promise<void> {
    const r = this.reservation();
    if (!r || this.transitioning()) return;
    const label = IMPORT_RESERVATION_STATUS_LABELS[to];
    const verb = to === 'cancelled' ? 'cancelar' : `marcar como "${label}"`;
    const confirmed = await confirmAction({
      title: 'Cambiar estado de la reserva',
      text: `¿Confirmas ${verb} la reserva de importación?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirmed) return;

    this.actionError.set(null);
    this.transitioning.set(true);
    try {
      await this.reservationService.updateStatus(r.id, to);
      showToast('success', `Reserva de importación: ${label}`, 3000);
      await this.load(r.id);
    } catch (err) {
      const msg = this.errorText(err, 'No se pudo cambiar el estado de la reserva');
      this.actionError.set(msg);
      showToast('error', msg, 5000);
    } finally {
      this.transitioning.set(false);
    }
  }

  async markReservePaid(): Promise<void> {
    const r = this.reservation();
    if (!r || this.paying()) return;
    const date = this.reserveDate();
    if (!date) {
      showToast('error', 'Selecciona la fecha de pago de la reserva', 3000);
      return;
    }
    await this.runPayment(
      () => this.reservationService.setReservePaidDate(r.id, toIsoDate(date)),
      'Reserva marcada como pagada',
    );
  }

  async markReservePending(): Promise<void> {
    const r = this.reservation();
    if (!r || this.paying()) return;
    await this.runPayment(
      () => this.reservationService.setReservePaidDate(r.id, null),
      'Reserva marcada como pendiente',
    );
  }

  async markBalancePaid(): Promise<void> {
    const r = this.reservation();
    if (!r || this.paying()) return;
    const date = this.balanceDate();
    if (!date) {
      showToast('error', 'Selecciona la fecha de pago del saldo', 3000);
      return;
    }
    await this.runPayment(
      () => this.reservationService.setBalancePaidDate(r.id, toIsoDate(date)),
      'Saldo marcado como pagado',
    );
  }

  async markBalancePending(): Promise<void> {
    const r = this.reservation();
    if (!r || this.paying()) return;
    await this.runPayment(
      () => this.reservationService.setBalancePaidDate(r.id, null),
      'Saldo marcado como pendiente',
    );
  }

  private async runPayment(
    action: () => Promise<ImportReservation>,
    okMessage: string,
  ): Promise<void> {
    this.actionError.set(null);
    this.paying.set(true);
    try {
      await action();
      showToast('success', okMessage, 3000);
      const id = this.reservation()?.id;
      if (id) await this.load(id);
    } catch (err) {
      const msg = this.errorText(err, 'No se pudo actualizar el pago de la reserva');
      this.actionError.set(msg);
      showToast('error', msg, 4000);
    } finally {
      this.paying.set(false);
    }
  }
}
