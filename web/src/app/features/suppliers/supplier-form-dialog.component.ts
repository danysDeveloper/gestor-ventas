import { Component, inject } from '@angular/core';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Plus } from '@primeicons/angular/plus';
import { Trash } from '@primeicons/angular/trash';
import type { Supplier, SupplierInput } from '../../core/models/supplier.model';
import type { SupplierVale } from '../../core/vale';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';

/** Un vale debe tener título y texto, o estar completamente vacío. */
function valePairValidator(group: AbstractControl): ValidationErrors | null {
  const title = String(group.get('title')?.value ?? '').trim();
  const template = String(group.get('template')?.value ?? '').trim();
  if (title === '' && template === '') return null;
  return title !== '' && template !== '' ? null : { incompleteVale: true };
}

/**
 * Diálogo de alta/edición de proveedor. Se abre con `ModalService`:
 * - `data: Supplier | null` → null = crear, Supplier = editar.
 * - Devuelve `SupplierInput` al confirmar o `undefined` al cancelar.
 *
 * Incluye los vales de venta del proveedor: cada uno tiene un título (tipo de
 * vale) y una plantilla de texto con variables `{{clave}}` que se rellenan al
 * crear un pedido.
 */
@Component({
  selector: 'app-supplier-form-dialog',
  imports: [ReactiveFormsModule, Plus, Trash],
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

      <div class="field full-width" formArrayName="vales">
        <span class="field-label">Vales de WhatsApp</span>
        <p class="vale-hint">
          Cada vale es una plantilla con título y texto. Se rellena con los datos del pedido y
          se copia desde la tabla de pedidos con el botón «Copiar vale».
        </p>

        @for (vale of vales.controls; track $index; let i = $index) {
          <div class="vale-card" [formGroupName]="i">
            <div class="vale-card-head">
              <div class="field">
                <label class="field-label" [attr.for]="'supplier-vale-title-' + i">
                  Título del vale
                </label>
                <input
                  class="input"
                  [id]="'supplier-vale-title-' + i"
                  formControlName="title"
                  placeholder="Ej.: Recogida"
                />
              </div>
              <button
                type="button"
                class="btn btn-danger-text btn-icon btn-sm"
                (click)="removeVale(i)"
                title="Quitar vale"
                aria-label="Quitar vale"
              >
                <svg data-p-icon="trash" aria-hidden="true"></svg>
              </button>
            </div>
            <div class="field">
              <label class="field-label" [attr.for]="'supplier-vale-template-' + i">
                Texto del vale
              </label>
              <textarea
                class="input"
                [id]="'supplier-vale-template-' + i"
                formControlName="template"
                rows="7"
              ></textarea>
            </div>
            @if (vale.hasError('incompleteVale')) {
              <small class="field-error">El vale necesita título y texto</small>
            }
          </div>
        }

        <button type="button" class="btn btn-outline btn-sm" (click)="addVale()">
          <svg data-p-icon="plus" aria-hidden="true"></svg>
          <span>Agregar vale</span>
        </button>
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
    .vale-hint {
      margin: 0;
      color: var(--color-muted);
      font-size: var(--text-xs);
      line-height: 1.4;
      overflow-wrap: anywhere;
    }
    .vale-card {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      padding: var(--space-sm);
      border: 1px solid var(--color-rule);
      border-radius: var(--radius-input);
      background: var(--color-cotton);
    }
    .vale-card-head {
      display: flex;
      align-items: flex-end;
      gap: var(--space-xs);
    }
    .vale-card-head .field {
      flex: 1;
    }
    .vale-card-head .btn {
      margin-bottom: 2px;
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
    vales: this.fb.array<FormGroup>((this.data?.vales ?? []).map((v) => this.valeGroup(v))),
  });

  protected get vales(): FormArray<FormGroup> {
    return this.form.controls.vales;
  }

  private valeGroup(vale: SupplierVale = { title: '', template: '' }): FormGroup {
    return this.fb.nonNullable.group(
      { title: [vale.title], template: [vale.template] },
      { validators: valePairValidator },
    );
  }

  protected addVale(): void {
    this.vales.push(this.valeGroup());
  }

  protected removeVale(index: number): void {
    this.vales.removeAt(index);
  }

  protected submit(): void {
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const vales: SupplierVale[] = this.vales.controls
      .map((g) => {
        const v = g.getRawValue() as { title: string; template: string };
        return { title: v.title.trim(), template: v.template.trim() };
      })
      .filter((v) => v.title !== '' && v.template !== '');
    const input: SupplierInput = {
      name: value.name.trim(),
      contactName: value.contactName.trim() || undefined,
      phone: value.phone.trim() || undefined,
      email: value.email.trim() || undefined,
      notes: value.notes.trim() || undefined,
      vales,
    };
    this.dialogRef.close(input);
  }
}
