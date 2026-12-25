import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { Customer, CustomerInput } from '../../core/models/customer.model';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';

/**
 * Diálogo de alta/edición de cliente. Se abre con `ModalService`:
 * - `data: Customer | null` → null = crear, Customer = editar.
 * - Devuelve `CustomerInput` al confirmar o `undefined` al cancelar.
 */
@Component({
  selector: 'app-customer-form-dialog',
  imports: [ReactiveFormsModule],
  template: `
    <form [formGroup]="form" id="customer-form" class="customer-form">
      <div class="field full-width">
        <label class="field-label" for="customer-name">Nombre</label>
        <input class="input" id="customer-name" formControlName="name" autocomplete="name" />
        @if (form.controls.name.hasError('required')) {
          <small class="field-error">El nombre es obligatorio</small>
        }
      </div>

      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="customer-phone">Teléfono</label>
          <input
            class="input"
            id="customer-phone"
            formControlName="phone"
            type="tel"
            autocomplete="tel"
          />
        </div>

        <div class="field half-width">
          <label class="field-label" for="customer-email">Email</label>
          <input
            class="input"
            id="customer-email"
            formControlName="email"
            type="email"
            autocomplete="email"
          />
          @if (form.controls.email.hasError('email')) {
            <small class="field-error">Email no válido</small>
          }
        </div>
      </div>

      <div class="field full-width">
        <label class="field-label" for="customer-address">Dirección</label>
        <input
          class="input"
          id="customer-address"
          formControlName="address"
          autocomplete="street-address"
        />
      </div>

      <div class="field full-width">
        <label class="field-label" for="customer-notes">Notas</label>
        <textarea class="input" id="customer-notes" formControlName="notes" rows="3"></textarea>
      </div>
    </form>

    <div class="dialog-actions">
      <button type="button" class="btn btn-text" (click)="dialogRef.close()">Cancelar</button>
      <button
        type="submit"
        class="btn btn-primary"
        form="customer-form"
        [disabled]="form.invalid"
        (click)="submit()"
      >
        {{ isEdit ? 'Guardar' : 'Crear' }}
      </button>
    </div>
  `,
  styles: `
    .customer-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      min-width: min(320px, 100%);
      padding-top: var(--space-xs);
    }
  `,
})
export class CustomerFormDialogComponent {
  protected readonly dialogRef = inject<ModalRef<CustomerInput>>(ModalRef);
  private readonly data = inject<Customer | null>(MODAL_DATA);
  private readonly fb = inject(FormBuilder);

  protected readonly isEdit = !!this.data;

  protected readonly form = this.fb.nonNullable.group({
    name: [this.data?.name ?? '', Validators.required],
    phone: [this.data?.phone ?? ''],
    email: [this.data?.email ?? '', Validators.email],
    address: [this.data?.address ?? ''],
    notes: [this.data?.notes ?? ''],
  });

  protected submit(): void {
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const input: CustomerInput = {
      name: value.name.trim(),
      phone: value.phone.trim() || undefined,
      email: value.email.trim() || undefined,
      address: value.address.trim() || undefined,
      notes: value.notes.trim() || undefined,
    };
    this.dialogRef.close(input);
  }
}
