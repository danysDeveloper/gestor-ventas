import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { Supplier, SupplierInput } from '../../core/models/supplier.model';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';

/**
 * Diálogo de alta/edición de proveedor. Se abre con `ModalService`:
 * - `data: Supplier | null` → null = crear, Supplier = editar.
 * - Devuelve `SupplierInput` al confirmar o `undefined` al cancelar.
 */
@Component({
  selector: 'app-supplier-form-dialog',
  imports: [ReactiveFormsModule],
  template: `
    <form [formGroup]="form" id="supplier-form" class="supplier-form">
      <div class="field full-width">
        <label class="field-label" for="supplier-name">Nombre</label>
        <input
          class="input"
          id="supplier-name"
          formControlName="name"
          autocomplete="organization"
        />
        @if (form.controls.name.hasError('required')) {
          <small class="field-error">El nombre es obligatorio</small>
        }
      </div>

      <div class="field full-width">
        <label class="field-label" for="supplier-contact-name">Contacto</label>
        <input class="input" id="supplier-contact-name" formControlName="contactName" />
      </div>

      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="supplier-phone">Teléfono</label>
          <input class="input" id="supplier-phone" formControlName="phone" type="tel" />
        </div>

        <div class="field half-width">
          <label class="field-label" for="supplier-email">Email</label>
          <input class="input" id="supplier-email" formControlName="email" type="email" />
          @if (form.controls.email.hasError('email')) {
            <small class="field-error">Email no válido</small>
          }
        </div>
      </div>

      <div class="field full-width">
        <label class="field-label" for="supplier-notes">Notas</label>
        <textarea class="input" id="supplier-notes" formControlName="notes" rows="3"></textarea>
      </div>
    </form>

    <div class="dialog-actions">
      <button type="button" class="btn btn-text" (click)="dialogRef.close()">Cancelar</button>
      <button
        type="submit"
        class="btn btn-primary"
        form="supplier-form"
        [disabled]="form.invalid"
        (click)="submit()"
      >
        {{ isEdit ? 'Guardar' : 'Crear' }}
      </button>
    </div>
  `,
  styles: `
    .supplier-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      min-width: min(320px, 100%);
      padding-top: var(--space-xs);
    }
  `,
})
export class SupplierFormDialogComponent {
  protected readonly dialogRef = inject<ModalRef<SupplierInput>>(ModalRef);
  private readonly data = inject<Supplier | null>(MODAL_DATA);
  private readonly fb = inject(FormBuilder);

  protected readonly isEdit = !!this.data;

  protected readonly form = this.fb.nonNullable.group({
    name: [this.data?.name ?? '', Validators.required],
    contactName: [this.data?.contactName ?? ''],
    phone: [this.data?.phone ?? ''],
    email: [this.data?.email ?? '', Validators.email],
    notes: [this.data?.notes ?? ''],
  });

  protected submit(): void {
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const input: SupplierInput = {
      name: value.name.trim(),
      contactName: value.contactName.trim() || undefined,
      phone: value.phone.trim() || undefined,
      email: value.email.trim() || undefined,
      notes: value.notes.trim() || undefined,
    };
    this.dialogRef.close(input);
  }
}
