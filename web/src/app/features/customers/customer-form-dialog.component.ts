import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { Customer, CustomerInput } from '../../core/models/customer.model';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';
import { ScammerAlertService } from '../scammers/scammer-alert.service';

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
            (blur)="onPhoneBlur()"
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

      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="customer-mipyme">MIPYME</label>
          <input type="checkbox" id="customer-mipyme" formControlName="isMipyme" />
        </div>

        <div class="field half-width">
          <label class="field-label" for="customer-has-import-permit">Tiene permiso de importación</label>
          <input type="checkbox" id="customer-has-import-permit" formControlName="hasImportPermit" />
        </div>
      </div>

      @if (form.controls.hasImportPermit.value) {
        <div class="field full-width">
          <label class="field-label" for="customer-import-permit">Nº de permiso</label>
          <input
            class="input"
            id="customer-import-permit"
            formControlName="importPermitNumber"
            placeholder="Ej. P-123"
          />
        </div>
      }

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
  private readonly scammerAlert = inject(ScammerAlertService);

  /** Teléfono ya confirmado por el usuario (no se vuelve a preguntar). */
  private confirmedPhone: string | null = null;
  /** Comprobación en curso, para reutilizarla al guardar. */
  private pendingPhone: string | null = null;
  private pendingResult: Promise<boolean> | null = null;
  private checkSeq = 0;

  protected readonly isEdit = !!this.data;

  protected readonly form = this.fb.nonNullable.group({
    name: [this.data?.name ?? '', Validators.required],
    phone: [this.data?.phone ?? ''],
    email: [this.data?.email ?? '', Validators.email],
    address: [this.data?.address ?? ''],
    notes: [this.data?.notes ?? ''],
    isMipyme: [this.data?.isMipyme ?? false],
    hasImportPermit: [this.data?.hasImportPermit ?? false],
    importPermitNumber: [this.data?.importPermitNumber ?? ''],
  });

  /**
   * Comprueba un teléfono contra la lista de estafadores. Evita repetir la
   * consulta si ya se confirmó el mismo teléfono. Devuelve `true` si se puede
   * continuar.
   */
  private checkPhone(phone: string | undefined, onRejected?: () => void): Promise<boolean> {
    if (!phone) return Promise.resolve(true);
    if (this.confirmedPhone === phone) return Promise.resolve(true);
    const seq = ++this.checkSeq;
    const promise = this.scammerAlert.confirmIfReported(phone).then((ok) => {
      if (seq === this.checkSeq) {
        this.pendingPhone = null;
        this.pendingResult = null;
        if (ok) this.confirmedPhone = phone;
        else {
          this.confirmedPhone = null;
          onRejected?.();
        }
      }
      return ok;
    });
    this.pendingPhone = phone;
    this.pendingResult = promise;
    return promise;
  }

  /** Comprueba el teléfono al salir del campo; si cancela, lo limpia. */
  protected onPhoneBlur(): void {
    const phone = (this.form.controls.phone.value ?? '').trim();
    if (!phone) {
      this.confirmedPhone = null;
      return;
    }
    void this.checkPhone(phone, () => {
      if ((this.form.controls.phone.value ?? '').trim() === phone) {
        this.form.controls.phone.setValue('');
      }
    });
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const phone = value.phone.trim() || undefined;
    if (phone && this.confirmedPhone !== phone) {
      const proceed =
        this.pendingPhone === phone && this.pendingResult
          ? await this.pendingResult
          : await this.checkPhone(phone);
      if (!proceed) return;
    }
    const input: CustomerInput = {
      name: value.name.trim(),
      phone,
      email: value.email.trim() || undefined,
      address: value.address.trim() || undefined,
      notes: value.notes.trim() || undefined,
      isMipyme: value.isMipyme,
      hasImportPermit: value.hasImportPermit,
      // Sin permiso marcado el nº no se guarda.
      importPermitNumber:
        value.hasImportPermit && value.importPermitNumber.trim() ? value.importPermitNumber.trim() : undefined,
    };
    this.dialogRef.close(input);
  }
}
