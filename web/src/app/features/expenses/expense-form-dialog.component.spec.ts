import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { vi } from 'vitest';
import { ExpenseFormDialogComponent } from './expense-form-dialog.component';
import type { ExpenseInput } from '../../core/models/expense.model';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';

describe('ExpenseFormDialogComponent', () => {
  let fixture: ComponentFixture<ExpenseFormDialogComponent>;
  let closeSpy: ReturnType<typeof vi.fn>;

  const create = async (data: unknown = null) => {
    closeSpy = vi.fn();
    await TestBed.configureTestingModule({
      imports: [ExpenseFormDialogComponent],
      providers: [
        { provide: ModalRef, useValue: { close: closeSpy } },
        { provide: MODAL_DATA, useValue: data },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ExpenseFormDialogComponent);
    fixture.detectChanges();
    return fixture.componentInstance as unknown as {
      form: FormGroup;
      submit(): void;
    };
  };

  afterEach(() => TestBed.resetTestingModule());

  it('inicializa con monto vacío, fecha de hoy, categoría Otro, moneda USD e inválido', async () => {
    const c = await create();
    expect(c.form.controls['amount'].value).toBeNull();
    expect(c.form.controls['category'].value).toBe('Otro');
    expect(c.form.controls['currency'].value).toBe('USD');
    expect(c.form.controls['expenseDate'].value).toBeInstanceOf(Date);
    expect(c.form.invalid).toBe(true);
    expect(c.form.controls['amount'].hasError('required')).toBe(true);
  });

  it('rechaza montos <= 0', async () => {
    const c = await create();
    c.form.patchValue({ amount: 0 });
    expect(c.form.controls['amount'].hasError('min')).toBe(true);
    c.form.patchValue({ amount: -5 });
    expect(c.form.controls['amount'].hasError('min')).toBe(true);
  });

  it('rechaza fechas futuras', async () => {
    const c = await create();
    const future = new Date();
    future.setDate(future.getDate() + 1);
    c.form.patchValue({
      amount: 10,
      category: 'Compra',
      expenseDate: future,
    });
    expect(c.form.controls['expenseDate'].hasError('maxDate')).toBe(true);
    expect(c.form.invalid).toBe(true);
    c.submit();
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('no cierra si el formulario es inválido', async () => {
    const c = await create();
    c.submit();
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('submit cierra el diálogo con ExpenseInput', async () => {
    const c = await create();
    c.form.patchValue({
      amount: 49.9,
      category: '  Envío  ',
      description: '  Paquete DHL ',
      expenseDate: new Date(2025, 2, 15),
      currency: 'CUP',
    });
    c.submit();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as ExpenseInput;
    expect(input).toEqual({
      amount: 49.9,
      category: 'Envío',
      description: 'Paquete DHL',
      expenseDate: '2025-03-15',
      currency: 'CUP',
    });
  });

  it('submit con descripción vacía la omite', async () => {
    const c = await create();
    c.form.patchValue({
      amount: 10,
      category: 'Compra',
      description: '   ',
      expenseDate: new Date(2025, 0, 1),
    });
    c.submit();
    const input = closeSpy.mock.calls[0][0] as ExpenseInput;
    expect(input.description).toBeUndefined();
    expect(input.expenseDate).toBe('2025-01-01');
  });

  it('precarga datos al editar', async () => {
    const expense = {
      id: 'e1',
      category: 'Publicidad',
      amount: 120.5,
      description: 'Facebook Ads',
      expenseDate: '2025-04-10',
      currency: 'CUP',
      createdAt: 't',
      updatedAt: 't',
    };
    const c = await create(expense);
    expect(c.form.controls['amount'].value).toBe(120.5);
    expect(c.form.controls['category'].value).toBe('Publicidad');
    expect(c.form.controls['description'].value).toBe('Facebook Ads');
    expect(c.form.controls['currency'].value).toBe('CUP');
    expect(c.form.valid).toBe(true);
  });
});
