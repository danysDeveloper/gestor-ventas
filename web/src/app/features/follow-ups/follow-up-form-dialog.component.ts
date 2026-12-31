import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  FOLLOW_UP_KINDS,
  FOLLOW_UP_KIND_LABELS,
  FOLLOW_UP_STATUSES,
  FOLLOW_UP_STATUS_LABELS,
  validateFollowUpInput,
  type FollowUp,
  type FollowUpInput,
  type FollowUpPrefill,
} from '../../core/follow-up';
import {
  DateValueAccessorDirective,
  toIsoDate,
} from '../../shared/ui/date-value-accessor.directive';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';

/** Datos de apertura del diálogo de seguimiento. */
export interface FollowUpFormData {
  followUp: FollowUp | null;
  prefill?: FollowUpPrefill;
}

function parseIsoDate(value?: string): Date | null {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

/**
 * Diálogo de alta/edición de un seguimiento. Se abre con `ModalService`:
 * - `data: FollowUpFormData` → `followUp` null = crear (con precarga opcional), FollowUp = editar.
 * - Devuelve `FollowUpInput` al confirmar o `undefined` al cancelar.
 */
@Component({
  selector: 'app-follow-up-form-dialog',
  imports: [ReactiveFormsModule, DateValueAccessorDirective],
  template: `
    <form [formGroup]="form" id="follow-up-form" class="follow-up-form">
      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="followup-customer">Cliente</label>
          <input
            class="input"
            id="followup-customer"
            formControlName="customerName"
            autocomplete="off"
          />
          @if (form.controls.customerName.touched && form.controls.customerName.hasError('required')) {
            <small class="field-error">El nombre del cliente es obligatorio</small>
          }
        </div>
        <div class="field half-width">
          <label class="field-label" for="followup-phone">Teléfono</label>
          <input class="input" id="followup-phone" formControlName="phone" type="tel" autocomplete="off" />
        </div>
      </div>

      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="followup-kind">Tipo</label>
          <select class="input" id="followup-kind" formControlName="kind">
            @for (kind of kinds; track kind) {
              <option [value]="kind">{{ kindLabels[kind] }}</option>
            }
          </select>
        </div>
        <div class="field half-width">
          <label class="field-label" for="followup-status">Estado</label>
          <select class="input" id="followup-status" formControlName="status">
            @for (status of statuses; track status) {
              <option [value]="status">{{ statusLabels[status] }}</option>
            }
          </select>
        </div>
      </div>

      <div class="field full-width">
        <label class="field-label" for="followup-subject">Qué compró / qué busca</label>
        <input
          class="input"
          id="followup-subject"
          formControlName="subject"
          placeholder="Ej. Camiseta talla M, o pieza que está buscando"
        />
      </div>

      <div class="field full-width">
        <label class="field-label" for="followup-note">Nota</label>
        <textarea class="input" id="followup-note" formControlName="note" rows="3"></textarea>
      </div>

      <div class="field half-width">
        <label class="field-label" for="followup-next">Próximo contacto</label>
        <input class="input" id="followup-next" type="date" formControlName="nextContactDate" />
      </div>

      @if (formError(); as msg) {
        <p class="error-message" role="alert">{{ msg }}</p>
      }
    </form>

    <div class="dialog-actions">
      <button type="button" class="btn btn-text" (click)="dialogRef.close()">Cancelar</button>
      <button type="submit" class="btn btn-primary" form="follow-up-form" (click)="submit()">
        {{ isEdit ? 'Guardar cambios' : 'Crear seguimiento' }}
      </button>
    </div>
  `,
  styles: `
    .follow-up-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      min-width: min(420px, 100%);
      padding-top: var(--space-xs);
    }
  `,
})
export class FollowUpFormDialogComponent {
  protected readonly dialogRef = inject<ModalRef<FollowUpInput>>(ModalRef);
  private readonly data = inject<FollowUpFormData>(MODAL_DATA);
  private readonly fb = inject(FormBuilder);

  protected readonly isEdit = !!this.data?.followUp;
  readonly formError = signal<string | null>(null);

  protected readonly kinds = FOLLOW_UP_KINDS;
  protected readonly statuses = FOLLOW_UP_STATUSES;
  protected readonly kindLabels = FOLLOW_UP_KIND_LABELS;
  protected readonly statusLabels = FOLLOW_UP_STATUS_LABELS;

  protected readonly form = this.fb.group({
    customerName: this.fb.nonNullable.control(
      this.data?.followUp?.customerName ?? this.data?.prefill?.customerName ?? '',
      Validators.required,
    ),
    phone: this.fb.nonNullable.control(
      this.data?.followUp?.phone ?? this.data?.prefill?.phone ?? '',
    ),
    kind: this.fb.nonNullable.control(
      this.data?.followUp?.kind ?? this.data?.prefill?.kind ?? 'postventa',
    ),
    status: this.fb.nonNullable.control(this.data?.followUp?.status ?? 'pendiente'),
    subject: this.fb.nonNullable.control(
      this.data?.followUp?.subject ?? this.data?.prefill?.subject ?? '',
    ),
    note: this.fb.nonNullable.control(this.data?.followUp?.note ?? ''),
    nextContactDate: this.fb.control<Date | null>(
      parseIsoDate(this.data?.followUp?.nextContactDate),
    ),
  });

  submit(): void {
    this.formError.set(null);
    const value = this.form.getRawValue();
    const input: FollowUpInput = {
      customerId: this.data?.followUp?.customerId ?? this.data?.prefill?.customerId,
      orderId: this.data?.followUp?.orderId ?? this.data?.prefill?.orderId,
      customerName: value.customerName.trim(),
      phone: value.phone.trim() || undefined,
      kind: value.kind as FollowUpInput['kind'],
      subject: value.subject.trim() || undefined,
      note: value.note.trim() || undefined,
      status: value.status as FollowUpInput['status'],
      nextContactDate: value.nextContactDate ? toIsoDate(value.nextContactDate) : undefined,
    };
    const errors = validateFollowUpInput(input);
    if (errors.length > 0) {
      this.formError.set(errors.join('. '));
      return;
    }
    this.dialogRef.close(input);
  }
}
