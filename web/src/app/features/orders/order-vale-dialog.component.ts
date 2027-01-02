import { Component, OnInit, inject, signal } from '@angular/core';
import { FormArray, FormBuilder, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Copy } from '@primeicons/angular/copy';
import type { OrderWithItems } from '../../core/models/order.model';
import type { OrderVale } from '../../core/vale';
import { copyText } from '../../shared/ui/clipboard';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';
import { showToast } from '../../shared/ui/swal';
import { OrderService } from './order.service';

interface OrderValeData {
  orderId: string;
}

/**
 * Diálogo «Copiar vale»: muestra los vales que se llenaron y guardaron al
 * crear el pedido, deja editarlos y copia el texto seleccionado al
 * portapapeles para pegarlo en WhatsApp. El encabezado y el cerrar los pone
 * `<ui-modal-host>`.
 */
@Component({
  selector: 'app-order-vale-dialog',
  imports: [ReactiveFormsModule, Copy],
  template: `
    <div class="vale-copy">
      @if (loading()) {
        <div class="loading" role="status" aria-label="Cargando">
          <span class="spinner"></span>
        </div>
      } @else if (errorMessage(); as msg) {
        <p class="error-message" role="alert">{{ msg }}</p>
      } @else if (vales().length === 0) {
        <p class="vale-warning" role="alert">Este pedido no tiene vales guardados.</p>
      } @else {
        @if (vales().length > 1) {
          <fieldset class="vale-group">
            <legend>Vales</legend>
            <div class="vale-options">
              @for (vale of vales(); track $index; let i = $index) {
                <label class="checkbox-field">
                  <input
                    type="checkbox"
                    [checked]="isSelected(i)"
                    (change)="toggle(i, $any($event.target).checked)"
                  />
                  <span>{{ valeLabel(vale) }}</span>
                </label>
              }
            </div>
          </fieldset>
        }

        <div [formGroup]="valeForm">
          <div formArrayName="texts" class="vale-texts">
            @for (ctrl of valeTexts.controls; track ctrl; let i = $index) {
              @if (isSelected(i)) {
                <div class="field">
                  <label class="field-label" [for]="'order-vale-text-' + i">
                    {{ valeLabel(vales()[i]) }}
                  </label>
                  <textarea
                    class="input vale-textarea"
                    [id]="'order-vale-text-' + i"
                    [formControlName]="i"
                    rows="12"
                  ></textarea>
                </div>
              }
            }
          </div>
        </div>

        @if (error(); as err) {
          <p class="field-error" role="alert">{{ err }}</p>
        }

        <div class="dialog-actions">
          <button type="button" class="btn btn-text" (click)="close()">Cancelar</button>
          <button type="button" class="btn btn-primary" (click)="copy()">
            <svg data-p-icon="copy" aria-hidden="true"></svg>
            <span>Copiar</span>
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .vale-copy {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      padding-top: var(--space-xs);
      min-width: min(560px, 100%);
    }
    .vale-warning {
      margin: 0;
      padding: var(--space-xs) var(--space-sm);
      border: 1px solid var(--color-rule);
      border-radius: var(--radius-input);
      color: var(--color-error);
      font-size: var(--text-sm);
    }
    .vale-group {
      border: 0;
      margin: 0;
      padding: 0;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .vale-group legend {
      padding: 0;
      margin-bottom: var(--space-2xs);
      font-size: var(--text-sm);
      font-weight: 500;
      color: var(--color-muted);
    }
    .vale-options {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .vale-texts {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
    }
    .vale-textarea {
      width: 100%;
      min-height: 220px;
      font-family: var(--font-mono);
      font-size: var(--text-sm);
      line-height: 1.5;
      resize: vertical;
    }
  `,
})
export class OrderValeDialogComponent implements OnInit {
  private readonly data = inject<OrderValeData | null>(MODAL_DATA);
  private readonly orderService = inject(OrderService);
  private readonly fb = inject(FormBuilder);
  private readonly dialogRef = inject<ModalRef<unknown>>(ModalRef);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly vales = signal<OrderVale[]>([]);
  readonly selection = signal<number[]>([]);
  readonly error = signal<string | null>(null);

  protected readonly valeForm: FormGroup = this.fb.group({
    texts: this.fb.array<FormControl<string>>([]),
  });

  get valeTexts(): FormArray<FormControl<string>> {
    return this.valeForm.controls['texts'] as FormArray<FormControl<string>>;
  }

  valeLabel(vale: OrderVale): string {
    const parts = [vale.supplierName, vale.title].filter((p): p is string => !!p);
    return parts.length > 0 ? parts.join(' · ') : 'Vale';
  }

  isSelected(index: number): boolean {
    return this.selection().includes(index);
  }

  async ngOnInit(): Promise<void> {
    const orderId = this.data?.orderId;
    if (!orderId) {
      this.errorMessage.set('No se indicó el pedido.');
      this.loading.set(false);
      return;
    }
    try {
      const order: OrderWithItems | null = await this.orderService.get(orderId);
      if (!order) {
        this.errorMessage.set('No se encontró el pedido.');
        return;
      }
      const vales = order.vales;
      this.vales.set(vales);
      const arr = this.valeTexts;
      arr.clear({ emitEvent: false });
      for (const vale of vales) {
        arr.push(this.fb.nonNullable.control(vale.text), { emitEvent: false });
      }
      this.selection.set(vales.length > 0 ? [0] : []);
    } catch {
      this.errorMessage.set('No se pudo cargar el vale del pedido.');
    } finally {
      this.loading.set(false);
    }
  }

  toggle(index: number, checked: boolean): void {
    this.selection.update((list) =>
      checked
        ? [...new Set([...list, index])].sort((a, b) => a - b)
        : list.filter((i) => i !== index),
    );
    this.error.set(null);
  }

  async copy(): Promise<void> {
    const selected = this.selection();
    if (selected.length === 0) {
      this.error.set('Selecciona al menos un vale.');
      return;
    }
    const raw = this.valeTexts.getRawValue();
    const texts = selected
      .map((i) => String(raw[i] ?? '').trim())
      .filter((t) => t !== '');
    if (texts.length === 0) {
      this.error.set('El vale está vacío. Escribe el texto del vale para copiarlo.');
      return;
    }
    this.error.set(null);
    const copied = await copyText(texts.join('\n\n'));
    if (copied) {
      showToast('success', 'Vale copiado', 3000);
    } else {
      showToast('error', 'No se pudo copiar al portapapeles', 4000);
    }
  }

  close(): void {
    this.dialogRef.close();
  }
}
