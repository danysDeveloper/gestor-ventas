import { Component, inject } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import {
  EXPENSE_CATEGORY_SUGGESTIONS,
  parseDateInputValue,
  toDateInputValue,
  type Expense,
  type ExpenseInput,
} from '../../core/models/expense.model';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';
import { DateValueAccessorDirective, toIsoDate } from '../../shared/ui/date-value-accessor.directive';

function maxDateValidator(max: Date): (control: AbstractControl) => ValidationErrors | null {
  const maxDay = new Date(max.getFullYear(), max.getMonth(), max.getDate()).getTime();
  return (control: AbstractControl) => {
    const value: unknown = control.value;
    if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;
    const day = new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
    return day > maxDay ? { maxDate: true } : null;
  };
}

/**
 * Diálogo de alta/edición de gasto. Se abre con `ModalService`:
 * - `data: Expense | null` → null = crear, Expense = editar.
 * - Devuelve `ExpenseInput` al confirmar o `undefined` al cancelar.
 * La categoría es texto libre con sugerencias (`<datalist>`).
 */
@Component({
  selector: 'app-expense-form-dialog',
  imports: [ReactiveFormsModule, DateValueAccessorDirective],
  template: `
    <form [formGroup]="form" id="expense-form" class="expense-form">
      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="expense-amount">Monto</label>
          <input
            class="input"
            id="expense-amount"
            formControlName="amount"
            type="number"
            min="0"
            step="0.01"
          />
          @if (form.controls.amount.hasError('required') || form.controls.amount.hasError('min')) {
            <small class="field-error">Ingresa un monto mayor a 0</small>
          }
        </div>

        <div class="field half-width">
          <label class="field-label" for="expense-date">Fecha</label>
          <input
            class="input"
            type="date"
            id="expense-date"
            formControlName="expenseDate"
            [attr.max]="todayIso"
          />
          @if (form.controls.expenseDate.hasError('required')) {
            <small class="field-error">La fecha es obligatoria</small>
          } @else if (form.controls.expenseDate.hasError('maxDate')) {
            <small class="field-error">La fecha no puede ser futura</small>
          }
        </div>

        <div class="field half-width">
          <label class="field-label" for="expense-currency">Moneda</label>
          <select class="input" id="expense-currency" formControlName="currency">
            <option value="USD">USD</option>
            <option value="CUP">CUP</option>
          </select>
        </div>
      </div>

      <div class="field full-width">
        <label class="field-label" for="expense-category">Categoría</label>
        <input
          class="input"
          id="expense-category"
          formControlName="category"
          list="expense-categories"
          placeholder="Ej. Compra, Envío, Publicidad..."
        />
        <datalist id="expense-categories">
          @for (c of categorySuggestions; track c) {
            <option [value]="c"></option>
          }
        </datalist>
        @if (form.controls.category.hasError('required')) {
          <small class="field-error">La categoría es obligatoria</small>
        }
      </div>

      <div class="field full-width">
        <label class="field-label" for="expense-description">Descripción</label>
        <textarea
          class="input"
          id="expense-description"
          formControlName="description"
          rows="2"
        ></textarea>
      </div>
    </form>

    <div class="dialog-actions">
      <button type="button" class="btn btn-text" (click)="dialogRef.close()">Cancelar</button>
      <button
        type="submit"
        class="btn btn-primary"
        form="expense-form"
        [disabled]="form.invalid"
        (click)="submit()"
      >
        {{ isEdit ? 'Guardar' : 'Crear' }}
      </button>
    </div>
  `,
  styles: `
    .expense-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      min-width: min(340px, 100%);
      padding-top: var(--space-xs);
    }
  `,
})
export class ExpenseFormDialogComponent {
  protected readonly dialogRef = inject<ModalRef<ExpenseInput>>(ModalRef);
  private readonly data = inject<Expense | null>(MODAL_DATA);
  private readonly fb = inject(FormBuilder);

  protected readonly isEdit = !!this.data;
  protected readonly categorySuggestions = EXPENSE_CATEGORY_SUGGESTIONS;
  /** Los gastos no pueden registrarse con fecha futura. */
  protected readonly today = new Date();
  /** Límite del picker nativo (el validador sigue protegiendo el valor). */
  protected readonly todayIso = toIsoDate(this.today);

  protected readonly form = this.fb.nonNullable.group({
    amount: [this.data?.amount ?? null, [Validators.required, Validators.min(0.01)]],
    expenseDate: [
      this.data ? parseDateInputValue(this.data.expenseDate) : new Date(),
      [Validators.required, maxDateValidator(this.today)],
    ],
    category: [this.data?.category ?? 'Otro', Validators.required],
    description: [this.data?.description ?? ''],
    currency: [this.data?.currency ?? 'USD'],
  });

  protected submit(): void {
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    if (!value.expenseDate) return;
    const input: ExpenseInput = {
      amount: Number(value.amount),
      expenseDate: toDateInputValue(value.expenseDate),
      category: value.category.trim(),
      description: value.description.trim() || undefined,
      // Moneda elegida en el selector (default USD).
      currency: value.currency,
    };
    this.dialogRef.close(input);
  }
}
