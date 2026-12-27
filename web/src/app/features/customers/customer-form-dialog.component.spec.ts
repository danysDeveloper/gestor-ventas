import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { vi } from 'vitest';
import { CustomerFormDialogComponent } from './customer-form-dialog.component';
import type { CustomerInput } from '../../core/models/customer.model';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';

describe('CustomerFormDialogComponent', () => {
  let fixture: ComponentFixture<CustomerFormDialogComponent>;
  let closeSpy: ReturnType<typeof vi.fn>;

  const create = async (data: unknown = null) => {
    closeSpy = vi.fn();
    await TestBed.configureTestingModule({
      imports: [CustomerFormDialogComponent],
      providers: [
        { provide: ModalRef, useValue: { close: closeSpy } },
        { provide: MODAL_DATA, useValue: data },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CustomerFormDialogComponent);
    fixture.detectChanges();
    return fixture.componentInstance as unknown as {
      form: FormGroup;
      submit(): void;
    };
  };

  afterEach(() => TestBed.resetTestingModule());

  it('inicializa el formulario vacío e inválido (nombre requerido)', async () => {
    const c = await create();
    expect(c.form.value).toEqual({
      name: '',
      phone: '',
      email: '',
      address: '',
      notes: '',
      isMipyme: false,
      hasImportPermit: false,
      importPermitNumber: '',
    });
    expect(c.form.invalid).toBe(true);
    expect(c.form.controls['name'].hasError('required')).toBe(true);
  });

  it('no cierra si el formulario es inválido', async () => {
    const c = await create();
    c.submit();
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('submit cierra el diálogo con CustomerInput', async () => {
    const c = await create();
    c.form.patchValue({
      name: '  Ana Pérez  ',
      phone: '  5551234  ',
      email: 'ana@mail.com',
      address: '  ',
      notes: '  nota ',
    });
    c.submit();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as CustomerInput;
    expect(input).toEqual({
      name: 'Ana Pérez',
      phone: '5551234',
      email: 'ana@mail.com',
      address: undefined,
      notes: 'nota',
      isMipyme: false,
      hasImportPermit: false,
      importPermitNumber: undefined,
    });
  });

  it('cliente nuevo con checkboxes marcados y nº de permiso devuelve el input completo', async () => {
    const c = await create();
    c.form.patchValue({
      name: 'Ana',
      isMipyme: true,
      hasImportPermit: true,
      importPermitNumber: ' P-123 ',
    });
    c.submit();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as CustomerInput;
    expect(input.isMipyme).toBe(true);
    expect(input.hasImportPermit).toBe(true);
    expect(input.importPermitNumber).toBe('P-123');
  });

  it('cliente sin permiso no envía nº', async () => {
    const c = await create();
    c.form.patchValue({
      name: 'Ana',
      isMipyme: true,
      hasImportPermit: false,
      importPermitNumber: 'X',
    });
    c.submit();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as CustomerInput;
    expect(input.isMipyme).toBe(true);
    expect(input.hasImportPermit).toBe(false);
    expect(input.importPermitNumber).toBeUndefined();
  });

  it('rechaza email inválido', async () => {
    const c = await create();
    c.form.patchValue({ name: 'Ana', email: 'no-es-email' });
    expect(c.form.invalid).toBe(true);
    c.submit();
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('precarga datos al editar', async () => {
    const customer = {
      id: 'c1',
      name: 'María López',
      phone: '555',
      email: 'm@x.com',
      address: 'Calle 1',
      notes: 'nota',
      isMipyme: true,
      hasImportPermit: true,
      importPermitNumber: 'P-1',
      createdAt: 't',
      updatedAt: 't',
    };
    const c = await create(customer);
    expect(c.form.value.name).toBe('María López');
    expect(c.form.value.phone).toBe('555');
    expect(c.form.value.address).toBe('Calle 1');
    expect(c.form.value.isMipyme).toBe(true);
    expect(c.form.value.hasImportPermit).toBe(true);
    expect(c.form.value.importPermitNumber).toBe('P-1');
    expect(c.form.valid).toBe(true);
  });
});
