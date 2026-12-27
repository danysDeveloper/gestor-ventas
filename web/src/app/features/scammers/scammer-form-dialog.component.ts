import { Component, inject, signal } from '@angular/core';
import {
  FormBuilder,
  FormControl,
  FormArray,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Plus } from '@primeicons/angular/plus';
import { Times } from '@primeicons/angular/times';
import { validateScammerInput, type Scammer, type ScammerInput } from '../../core/scammer';
import {
  DateValueAccessorDirective,
  toIsoDate,
} from '../../shared/ui/date-value-accessor.directive';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';

function parseIsoDate(value?: string): Date | null {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

/**
 * Diálogo de alta/edición de un reporte de estafador. Se abre con
 * `ModalService`:
 * - `data: Scammer | null` → null = crear, Scammer = editar.
 * - Devuelve `ScammerInput` al confirmar o `undefined` al cancelar.
 */
@Component({
  selector: 'app-scammer-form-dialog',
  imports: [ReactiveFormsModule, DateValueAccessorDirective, Plus, Times],
  template: `
    <form [formGroup]="form" id="scammer-form" class="scammer-form">
      <div class="field full-width">
        <label class="field-label" for="scammer-name">Nombre / Alias</label>
        <input class="input" id="scammer-name" formControlName="name" autocomplete="off" />
        @if (form.controls.name.touched && form.controls.name.hasError('required')) {
          <small class="field-error">El nombre es obligatorio</small>
        }
      </div>

      <div class="field full-width">
        <span class="field-label">Teléfonos</span>
        <div formArrayName="phones" class="phones">
          @for (phone of phones.controls; track phone; let i = $index) {
            <div class="phone-row">
              <label class="visually-hidden" [attr.for]="'scammer-phone-' + i">
                Teléfono {{ i + 1 }}
              </label>
              <input
                class="input phone-input"
                [id]="'scammer-phone-' + i"
                [formControlName]="i"
                type="tel"
                autocomplete="off"
                placeholder="+53 5555 1234"
              />
              @if (phones.length > 1) {
                <button
                  type="button"
                  class="btn btn-text btn-icon btn-sm remove-phone"
                  (click)="removePhone(i)"
                  title="Quitar teléfono"
                  aria-label="Quitar teléfono"
                >
                  <svg data-p-icon="times" aria-hidden="true"></svg>
                </button>
              }
            </div>
          }
        </div>
        <button type="button" class="btn btn-text btn-sm add-phone" (click)="addPhone()">
          <svg data-p-icon="plus" aria-hidden="true"></svg>
          <span>Agregar teléfono</span>
        </button>
      </div>

      <div class="field full-width">
        <label class="field-label" for="scammer-address">Dirección</label>
        <input class="input" id="scammer-address" formControlName="address" />
      </div>

      <div class="field full-width">
        <label class="field-label" for="scammer-details">Detalles</label>
        <textarea class="input" id="scammer-details" formControlName="details" rows="3"></textarea>
      </div>

      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="scammer-reported-by">Reportado por</label>
          <input class="input" id="scammer-reported-by" formControlName="reportedBy" />
        </div>
        <div class="field half-width">
          <label class="field-label" for="scammer-reported-at">Fecha del reporte</label>
          <input class="input" id="scammer-reported-at" type="date" formControlName="reportedAt" />
        </div>
      </div>

      @if (formError(); as msg) {
        <p class="error-message" role="alert">{{ msg }}</p>
      }
    </form>

    <div class="dialog-actions">
      <button type="button" class="btn btn-text" (click)="dialogRef.close()">Cancelar</button>
      <button type="submit" class="btn btn-primary" form="scammer-form" (click)="submit()">
        {{ isEdit ? 'Guardar cambios' : 'Crear reporte' }}
      </button>
    </div>
  `,
  styles: `
    .scammer-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      min-width: min(420px, 100%);
      padding-top: var(--space-xs);
    }
    .phones {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .phone-row {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .phone-row .input {
      flex: 1;
    }
    .add-phone {
      align-self: flex-start;
      margin-top: var(--space-2xs);
    }
  `,
})
export class ScammerFormDialogComponent {
  protected readonly dialogRef = inject<ModalRef<ScammerInput>>(ModalRef);
  private readonly data = inject<Scammer | null>(MODAL_DATA);
  private readonly fb = inject(FormBuilder);

  protected readonly isEdit = !!this.data;
  readonly formError = signal<string | null>(null);

  protected readonly form = this.fb.group({
    name: this.fb.nonNullable.control(this.data?.name ?? '', Validators.required),
    phones: this.fb.array<FormControl<string>>(
      (this.data?.phones.length ? this.data.phones : ['']).map(
        (phone) => new FormControl(phone, { nonNullable: true }),
      ),
    ),
    address: this.fb.nonNullable.control(this.data?.address ?? ''),
    details: this.fb.nonNullable.control(this.data?.details ?? ''),
    reportedBy: this.fb.nonNullable.control(this.data?.reportedBy ?? ''),
    reportedAt: this.fb.control<Date | null>(this.initialReportedAt()),
  });

  private initialReportedAt(): Date | null {
    if (!this.data) return new Date();
    return parseIsoDate(this.data.reportedAt);
  }

  protected get phones(): FormArray<FormControl<string>> {
    return this.form.controls.phones;
  }

  addPhone(): void {
    this.phones.push(new FormControl('', { nonNullable: true }));
  }

  removePhone(index: number): void {
    if (this.phones.length > 1) this.phones.removeAt(index);
  }

  submit(): void {
    this.formError.set(null);
    const value = this.form.getRawValue();
    const input: ScammerInput = {
      name: value.name.trim(),
      phones: value.phones.map((phone) => phone.trim()).filter((phone) => phone.length > 0),
      address: value.address.trim() || undefined,
      details: value.details.trim() || undefined,
      reportedBy: value.reportedBy.trim() || undefined,
      reportedAt: value.reportedAt ? toIsoDate(value.reportedAt) : '',
    };
    const errors = validateScammerInput(input);
    if (errors.length > 0) {
      this.formError.set(errors.join('. '));
      return;
    }
    this.dialogRef.close(input);
  }
}
