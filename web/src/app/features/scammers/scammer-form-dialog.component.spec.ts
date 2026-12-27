import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray, FormGroup } from '@angular/forms';
import type { Signal } from '@angular/core';
import { vi } from 'vitest';
import type { Scammer } from '../../core/scammer';
import { toIsoDate } from '../../shared/ui/date-value-accessor.directive';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';
import { ScammerFormDialogComponent } from './scammer-form-dialog.component';

interface DialogHarness {
  form: FormGroup;
  formError: Signal<string | null>;
  addPhone(): void;
  removePhone(index: number): void;
  submit(): void;
}

const existing: Scammer = {
  id: 'sc-1',
  name: 'Juan Pérez',
  phones: ['+53 5555-1234', '5555 1234'],
  phonesNormalized: ['55551234'],
  address: 'Calle 1',
  details: 'No pagó',
  reportedBy: 'Proveedor Uno',
  reportedAt: '2026-12-26',
  createdAt: '2026-12-26T10:00:00Z',
  updatedAt: '2026-12-26T10:00:00Z',
};

describe('ScammerFormDialogComponent', () => {
  let fixture: ComponentFixture<ScammerFormDialogComponent>;
  let closeSpy: ReturnType<typeof vi.fn>;

  const create = async (data: Scammer | null = null): Promise<DialogHarness> => {
    closeSpy = vi.fn();
    await TestBed.configureTestingModule({
      imports: [ScammerFormDialogComponent],
      providers: [
        { provide: ModalRef, useValue: { close: closeSpy } },
        { provide: MODAL_DATA, useValue: data },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ScammerFormDialogComponent);
    fixture.detectChanges();
    return fixture.componentInstance as unknown as DialogHarness;
  };

  const phonesOf = (c: DialogHarness): FormArray =>
    c.form.controls['phones'] as FormArray;

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('crear con 2 teléfonos devuelve ScammerInput completo con reportedAt YYYY-MM-DD', async () => {
    const c = await create();
    c.addPhone();
    phonesOf(c).setValue(['+53 5555-1234', '5555 1234']);
    c.form.patchValue({
      name: 'Juan Pérez',
      address: 'Calle 1',
      details: 'No pagó',
      reportedBy: 'Proveedor Uno',
      reportedAt: new Date(2026, 11, 26),
    });

    c.submit();

    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(closeSpy.mock.calls[0][0]).toEqual({
      name: 'Juan Pérez',
      phones: ['+53 5555-1234', '5555 1234'],
      address: 'Calle 1',
      details: 'No pagó',
      reportedBy: 'Proveedor Uno',
      reportedAt: '2026-12-26',
    });
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Crear reporte');
  });

  it('sin nombre no cierra y muestra formError', async () => {
    const c = await create();
    phonesOf(c).setValue(['+53 5555-1234']);

    c.submit();
    fixture.detectChanges();

    expect(closeSpy).not.toHaveBeenCalled();
    expect(c.formError()).toContain('El nombre es obligatorio');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'El nombre es obligatorio',
    );
  });

  it('sin teléfonos muestra formError y no cierra', async () => {
    const c = await create();
    c.form.patchValue({ name: 'Juan Pérez' });

    c.submit();
    fixture.detectChanges();

    expect(closeSpy).not.toHaveBeenCalled();
    expect(c.formError()).toContain('Agrega al menos un teléfono');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Agrega al menos un teléfono',
    );
  });

  it('teléfono 12 muestra formError y no cierra', async () => {
    const c = await create();
    c.form.patchValue({ name: 'Juan Pérez' });
    phonesOf(c).setValue(['12']);

    c.submit();
    fixture.detectChanges();

    expect(closeSpy).not.toHaveBeenCalled();
    expect(c.formError()).toContain('Teléfono inválido: usa entre 6 y 15 dígitos');
  });

  it('en edición carga los datos guardados y la fecha como Date', async () => {
    const c = await create(existing);

    expect(c.form.controls['name'].value).toBe('Juan Pérez');
    expect(phonesOf(c).getRawValue()).toEqual(['+53 5555-1234', '5555 1234']);
    expect(c.form.controls['address'].value).toBe('Calle 1');
    expect(c.form.controls['details'].value).toBe('No pagó');
    expect(c.form.controls['reportedBy'].value).toBe('Proveedor Uno');
    const reportedAt = c.form.controls['reportedAt'].value as Date;
    expect(reportedAt instanceof Date).toBe(true);
    expect(toIsoDate(reportedAt)).toBe('2026-12-26');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Guardar cambios');

    c.submit();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(closeSpy.mock.calls[0][0]).toMatchObject({
      name: 'Juan Pérez',
      phones: ['+53 5555-1234', '5555 1234'],
      reportedAt: '2026-12-26',
    });
  });

  it('agrega y quita teléfonos con los botones; quitar se oculta cuando solo queda uno', async () => {
    await create();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelectorAll('.phone-input').length).toBe(1);
    expect(el.querySelector('button.remove-phone')).toBeNull();

    (el.querySelector('button.add-phone') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.phone-input').length).toBe(2);
    expect(el.querySelectorAll('button.remove-phone').length).toBe(2);

    (el.querySelector('button.remove-phone') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.phone-input').length).toBe(1);
    expect(el.querySelector('button.remove-phone')).toBeNull();
  });
});
