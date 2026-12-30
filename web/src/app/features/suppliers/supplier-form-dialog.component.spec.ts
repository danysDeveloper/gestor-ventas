import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray, FormGroup } from '@angular/forms';
import { vi } from 'vitest';
import { SupplierFormDialogComponent } from './supplier-form-dialog.component';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';
import type { Supplier, SupplierInput } from '../../core/models/supplier.model';

interface FormApi {
  form: FormGroup;
  vales: FormArray<FormGroup>;
  addVale(): void;
  removeVale(index: number): void;
  submit(): void;
}

const supplier = (vales: Supplier['vales'] = []): Supplier => ({
  id: 's1',
  name: 'Electro Hogar',
  phone: '+53 5555-1111',
  vales,
  createdAt: 't',
  updatedAt: 't',
});

describe('SupplierFormDialogComponent (vales)', () => {
  let fixture: ComponentFixture<SupplierFormDialogComponent>;
  let closeSpy: ReturnType<typeof vi.fn>;

  const create = async (data: Supplier | null) => {
    closeSpy = vi.fn();
    await TestBed.configureTestingModule({
      imports: [SupplierFormDialogComponent],
      providers: [
        { provide: ModalRef, useValue: { close: closeSpy } },
        { provide: MODAL_DATA, useValue: data },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(SupplierFormDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.componentInstance as unknown as FormApi;
  };

  afterEach(() => TestBed.resetTestingModule());

  it('alta: agrega un vale y lo envía en el SupplierInput', async () => {
    const c = await create(null);
    c.form.controls['name'].setValue('  Electro Hogar  ');
    c.form.controls['phone'].setValue(' +53 5555-1111 ');

    expect(c.vales.length).toBe(0);
    c.addVale();
    expect(c.vales.length).toBe(1);
    const row = c.vales.at(0);
    row.patchValue({ title: ' Recogida ', template: ' Recoge {{cliente_nombre}} ' });
    fixture.detectChanges();
    expect(c.form.valid).toBe(true);

    c.submit();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as SupplierInput;
    expect(input.name).toBe('Electro Hogar');
    expect(input.phone).toBe('+53 5555-1111');
    expect(input.vales).toEqual([
      { title: 'Recogida', template: 'Recoge {{cliente_nombre}}' },
    ]);
  });

  it('edición: precarga los vales guardados y permite quitarlos', async () => {
    const c = await create(
      supplier([
        { title: 'Recogida', template: 'Recoge {{cliente_nombre}}' },
        { title: 'Entrega', template: 'Entrega a {{cliente_nombre}}' },
      ]),
    );
    const el = fixture.nativeElement as HTMLElement;
    expect(c.vales.length).toBe(2);
    expect(el.querySelectorAll('.vale-card').length).toBe(2);
    expect(el.querySelector('#supplier-vale-title-0')).toBeTruthy();
    expect(el.querySelector('#supplier-vale-template-1')).toBeTruthy();
    expect(c.vales.at(0).getRawValue()).toEqual({
      title: 'Recogida',
      template: 'Recoge {{cliente_nombre}}',
    });

    c.removeVale(1);
    expect(c.vales.length).toBe(1);
    c.submit();
    const input = closeSpy.mock.calls[0][0] as SupplierInput;
    expect(input.vales).toEqual([{ title: 'Recogida', template: 'Recoge {{cliente_nombre}}' }]);
  });

  it('una fila con solo título o solo texto es inválida y no se guarda', async () => {
    const c = await create(null);
    c.form.controls['name'].setValue('Proveedor');
    c.addVale();
    const row = c.vales.at(0);
    row.patchValue({ title: 'Solo título' });
    fixture.detectChanges();

    expect(row.hasError('incompleteVale')).toBe(true);
    expect(c.form.invalid).toBe(true);
    c.submit();
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('una fila vacía no bloquea el guardado y no se envía', async () => {
    const c = await create(supplier([{ title: 'Recogida', template: 'Hola' }]));
    c.addVale();
    fixture.detectChanges();
    expect(c.form.valid).toBe(true);
    c.submit();
    const input = closeSpy.mock.calls[0][0] as SupplierInput;
    expect(input.vales).toEqual([{ title: 'Recogida', template: 'Hola' }]);
  });

  it('muestra la sección de vales y el botón para agregar', async () => {
    await create(null);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Vales de WhatsApp');
    expect(el.textContent).not.toContain('{{gestor_nombre}}');
    expect(el.textContent).toContain('Agregar vale');
  });
});
