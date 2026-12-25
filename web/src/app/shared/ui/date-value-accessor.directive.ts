import { Directive, ElementRef, HostListener, forwardRef, inject } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

/** Fecha local (sin zona horaria) al formato del input: yyyy-MM-dd. */
export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoDate(value: string): Date | null {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

/**
 * Conecta el `<input type="date">` nativo con Angular Forms usando valores
 * `Date` (igual que hacia el DatePicker de PrimeNG): el control ve un Date,
 * el input ve yyyy-MM-dd. Se aplica automáticamente a los inputs de fecha
 * con ngModel/formControlName/formControl.
 */
@Directive({
  selector:
    'input[type=date][ngModel],input[type=date][formControlName],input[type=date][formControl]',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DateValueAccessorDirective),
      multi: true,
    },
  ],
})
export class DateValueAccessorDirective implements ControlValueAccessor {
  private readonly host = inject<ElementRef<HTMLInputElement>>(ElementRef);
  private onChange: (value: Date | null) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(value: Date | string | null): void {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      this.host.nativeElement.value = toIsoDate(value);
    } else if (typeof value === 'string' && value) {
      this.host.nativeElement.value = value; // ya viene yyyy-MM-dd
    } else {
      this.host.nativeElement.value = '';
    }
  }

  registerOnChange(fn: (value: Date | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.host.nativeElement.disabled = isDisabled;
  }

  @HostListener('input')
  protected onInput(): void {
    this.onChange(parseIsoDate(this.host.nativeElement.value));
  }

  @HostListener('blur')
  protected onBlur(): void {
    this.onTouched();
  }
}
