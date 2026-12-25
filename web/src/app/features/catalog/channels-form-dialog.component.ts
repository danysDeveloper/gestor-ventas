import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { Channel, ChannelInput } from '../../core/models/channel.model';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';

/**
 * Diálogo de alta/edición de canal de venta. Se abre con `ModalService`:
 * - `data: Channel | null` → null = crear, Channel = editar.
 * - Devuelve `ChannelInput` al confirmar o `undefined` al cancelar.
 */
@Component({
  selector: 'app-channels-form-dialog',
  imports: [ReactiveFormsModule],
  template: `
    <form [formGroup]="form" id="channel-form" class="channel-form">
      <div class="field full-width">
        <label class="field-label" for="channel-name">Nombre</label>
        <input class="input" id="channel-name" formControlName="name" autocomplete="off" />
        @if (form.controls.name.hasError('required')) {
          <small class="field-error">El nombre es obligatorio</small>
        }
      </div>

      <div class="field full-width">
        <label class="field-label" for="channel-notes">Notas</label>
        <textarea class="input" id="channel-notes" formControlName="notes" rows="3"></textarea>
      </div>

      <label class="checkbox-field">
        <input type="checkbox" id="channel-active" formControlName="active" />
        <span>Canal activo</span>
      </label>
    </form>

    <div class="dialog-actions">
      <button type="button" class="btn btn-text" (click)="dialogRef.close()">Cancelar</button>
      <button
        type="submit"
        class="btn btn-primary"
        form="channel-form"
        [disabled]="form.invalid"
        (click)="submit()"
      >
        {{ isEdit ? 'Guardar' : 'Crear' }}
      </button>
    </div>
  `,
  styles: `
    .channel-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      min-width: min(320px, 100%);
      padding-top: var(--space-xs);
    }
  `,
})
export class ChannelsFormDialogComponent {
  protected readonly dialogRef = inject<ModalRef<ChannelInput>>(ModalRef);
  private readonly data = inject<Channel | null>(MODAL_DATA);
  private readonly fb = inject(FormBuilder);

  protected readonly isEdit = !!this.data;

  readonly form = this.fb.nonNullable.group({
    name: [this.data?.name ?? '', Validators.required],
    notes: [this.data?.notes ?? ''],
    active: [this.data?.active ?? true],
  });

  protected submit(): void {
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const input: ChannelInput = {
      name: value.name.trim(),
      notes: value.notes.trim() || undefined,
      active: value.active,
    };
    this.dialogRef.close(input);
  }
}
