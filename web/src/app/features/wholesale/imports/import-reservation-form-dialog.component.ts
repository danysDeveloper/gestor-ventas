import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import type { Customer } from '../../../core/models/customer.model';
import type {
  ImportReservationInput,
  WholesaleOffer,
} from '../../../core/models/wholesale.model';
import { CURRENCIES, formatMoney, type Currency } from '../../../core/money';
import {
  computeImportReservation,
  isCustomerImportEligible,
  type ImportReservationCalc,
} from '../../../core/wholesale';
import { ModalRef } from '../../../shared/ui/modal';
import { CustomerService } from '../../customers/customer.service';
import { ScammerAlertService } from '../../scammers/scammer-alert.service';
import { WholesaleOfferService } from '../wholesale-offer.service';

/** Cantidad entera > 0 (los inputs type=number llegan como string). */
function positiveInt(control: AbstractControl): ValidationErrors | null {
  const n = Number(control.value);
  return Number.isInteger(n) && n > 0 ? null : { notPositiveInt: true };
}

/**
 * Diálogo de creación de reserva de importación. Se abre con `ModalService`
 * sin data y devuelve `ImportReservationInput` al confirmar o `undefined` al
 * cancelar.
 *
 * Solo ofrece clientes elegibles (MIPYME con permiso de importación) y
 * ofertas de importación activas. La vista previa calcula precio por
 * contenedor, total, reserva 10%, saldo 90% y comisión fija × contenedores
 * (en la moneda propia de la comisión) con `computeImportReservation`; los
 * errores de cálculo impiden cerrar.
 */
@Component({
  selector: 'app-import-reservation-form-dialog',
  imports: [ReactiveFormsModule],
  template: `
    <form [formGroup]="form" id="import-reservation-form" class="reservation-form">
      @if (!loading() && customers().length === 0) {
        <p class="notice" role="status">
          No hay clientes elegibles para reservas de importación. Un cliente debe ser MIPYME y
          tener permiso de importación.
        </p>
      }
      @if (!loading() && offers().length === 0) {
        <p class="notice" role="status">No hay ofertas de importación activas.</p>
      }

      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="import-reservation-customer">Cliente (MIPYME)</label>
          <select class="input" id="import-reservation-customer" formControlName="customerId">
            @for (opt of customerOptions(); track opt.id) {
              <option [value]="opt.id">{{ opt.label }}</option>
            }
          </select>
          @if (form.controls.customerId.invalid && form.controls.customerId.touched) {
            <small class="field-error">Selecciona un cliente elegible</small>
          }
        </div>

        <div class="field half-width">
          <label class="field-label" for="import-reservation-offer">Oferta de importación</label>
          <select class="input" id="import-reservation-offer" formControlName="offerId">
            @for (opt of offerOptions(); track opt.id) {
              <option [value]="opt.id">{{ opt.label }}</option>
            }
          </select>
          @if (form.controls.offerId.invalid && form.controls.offerId.touched) {
            <small class="field-error">Selecciona una oferta de importación</small>
          }
        </div>
      </div>

      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="import-reservation-currency">Moneda de pago</label>
          <select class="input" id="import-reservation-currency" formControlName="currency">
            @for (c of currencies; track c) {
              <option [value]="c">{{ c }}</option>
            }
          </select>
        </div>

        <div class="field half-width">
          <label class="field-label" for="import-reservation-containers">Contenedores</label>
          <input
            class="input"
            id="import-reservation-containers"
            formControlName="containers"
            type="number"
            min="1"
            step="1"
          />
          @if (form.controls.containers.invalid && form.controls.containers.touched) {
            <small class="field-error">Al menos 1 contenedor</small>
          }
        </div>
      </div>

      @if (preview(); as calc) {
        <div class="preview" aria-label="Vista previa de la reserva">
          <div>
            <span>Precio por contenedor</span>
            <strong>{{ money(calc.unitPrice, currency()) }}</strong>
          </div>
          <div>
            <span>Total</span>
            <strong>{{ money(calc.total, currency()) }}</strong>
          </div>
          <div>
            <span>Reserva (10%)</span>
            <strong>{{ money(calc.reserveAmount, currency()) }}</strong>
          </div>
          <div>
            <span>Saldo (90%)</span>
            <strong>{{ money(calc.balanceAmount, currency()) }}</strong>
          </div>
          <div>
            <span>Comisión (fija × contenedores)</span>
            <strong>{{ money(calc.commissionAmount, calc.commissionCurrency) }}</strong>
          </div>
        </div>
      } @else if (previewError(); as err) {
        <p class="error-message" role="alert">{{ err }}</p>
      }

      @if (formError(); as msg) {
        <p class="error-message" role="alert">{{ msg }}</p>
      }
    </form>

    <div class="dialog-actions">
      <button type="button" class="btn btn-text" (click)="dialogRef.close()">Cancelar</button>
      <button
        type="submit"
        class="btn btn-primary"
        form="import-reservation-form"
        [disabled]="form.invalid || submitting()"
        (click)="submit()"
      >
        Crear reserva
      </button>
    </div>
  `,
  styles: `
    .reservation-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      min-width: min(560px, 100%);
      max-width: 680px;
      padding-top: var(--space-xs);
    }
    .notice {
      margin: 0;
      padding: var(--space-xs) var(--space-sm);
      border-radius: var(--radius-input);
      background: var(--color-pending-wash);
      color: var(--color-pending);
      font-size: var(--text-sm);
    }
    .preview {
      margin-top: var(--space-sm);
      padding: var(--space-sm) var(--space-md);
      border-radius: var(--radius-card);
      background: var(--color-paper-2);
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      font-size: var(--text-sm);
    }
    .preview > div {
      display: flex;
      justify-content: space-between;
      gap: var(--space-md);
    }
    .preview span {
      color: var(--color-muted);
      font-family: var(--font-sans, inherit);
    }
  `,
})
export class ImportReservationFormDialogComponent implements OnInit {
  protected readonly dialogRef = inject<ModalRef<ImportReservationInput>>(ModalRef);
  private readonly fb = inject(FormBuilder);
  private readonly customerService = inject(CustomerService);
  private readonly offerService = inject(WholesaleOfferService);
  private readonly scammerAlert = inject(ScammerAlertService);

  protected readonly currencies = CURRENCIES;

  /** Solo clientes elegibles (MIPYME con permiso de importación). */
  readonly customers = signal<Customer[]>([]);
  /** Solo ofertas de importación activas. */
  readonly offers = signal<WholesaleOffer[]>([]);
  readonly loading = signal(true);
  readonly formError = signal<string | null>(null);
  readonly submitting = signal(false);

  readonly customerOptions = computed(() => [
    { id: '', label: 'Seleccionar cliente…' },
    ...this.customers().map((c) => ({ id: c.id, label: c.name })),
  ]);

  readonly offerOptions = computed(() => [
    { id: '', label: 'Seleccionar oferta…' },
    ...this.offers().map((o) => ({
      id: o.id,
      label: `${o.name} — ${o.supplierName ?? 'Sin proveedor'}`,
    })),
  ]);

  protected readonly form = this.fb.group({
    customerId: ['', Validators.required],
    offerId: ['', Validators.required],
    currency: ['USD' as Currency],
    containers: [1, [Validators.required, Validators.min(1), positiveInt]],
  });

  ngOnInit(): void {
    void this.loadMeta();
  }

  private async loadMeta(): Promise<void> {
    try {
      const [customers, offers] = await Promise.all([
        this.customerService.list(),
        this.offerService.list(),
      ]);
      this.customers.set(customers.filter(isCustomerImportEligible));
      this.offers.set(
        offers.filter((o) => o.kind === 'import' && o.status === 'active' && !o.deletedAt),
      );
    } catch {
      // Selects vacíos; el usuario puede cerrar y reintentar.
    } finally {
      this.loading.set(false);
    }
  }

  /** Moneda de pago seleccionada (USD por defecto). */
  currency(): Currency {
    return this.form.controls.currency.value === 'CUP' ? 'CUP' : 'USD';
  }

  private computePreview(): { calc: ImportReservationCalc } | { error: string } | null {
    const v = this.form.getRawValue() as {
      offerId?: string | null;
      containers?: number | string | null;
    };
    const offer = this.offers().find((o) => o.id === v.offerId);
    if (!offer) return null;
    try {
      return {
        calc: computeImportReservation(offer, Number(v.containers), this.currency()),
      };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'No se pudo calcular la reserva',
      };
    }
  }

  /** Cálculo de la reserva si la oferta y los contenedores son válidos. */
  preview(): ImportReservationCalc | null {
    const r = this.computePreview();
    return r && 'calc' in r ? r.calc : null;
  }

  /** Mensaje de dominio si el cálculo falla (p. ej. contenedores 0 o moneda sin precio). */
  previewError(): string | null {
    const r = this.computePreview();
    return r && 'error' in r ? r.error : null;
  }

  protected money(value: number, currency: Currency): string {
    return formatMoney(value, currency);
  }

  async submit(): Promise<void> {
    if (this.submitting()) return;
    this.formError.set(null);
    const r = this.computePreview();
    if (r && 'error' in r) {
      this.formError.set(r.error);
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    try {
      const v = this.form.getRawValue();
      const customerId = v.customerId as string;
      const selectedCustomer = this.customers().find((c) => c.id === customerId);
      const proceed = await this.scammerAlert.confirmIfReported(selectedCustomer?.phone);
      if (!proceed) return;

      const input: ImportReservationInput = {
        customerId,
        offerId: v.offerId as string,
        currency: this.currency(),
        containers: Number(v.containers),
      };
      this.dialogRef.close(input);
    } finally {
      this.submitting.set(false);
    }
  }
}
