import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import type { Signal } from '@angular/core';
import { vi } from 'vitest';
import type { FollowUp } from '../../core/follow-up';
import { toIsoDate } from '../../shared/ui/date-value-accessor.directive';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';
import {
  FollowUpFormDialogComponent,
  type FollowUpFormData,
} from './follow-up-form-dialog.component';

interface DialogHarness {
  form: FormGroup;
  formError: Signal<string | null>;
  submit(): void;
}

const existing: FollowUp = {
  id: 'f-1',
  customerId: 'c-1',
  orderId: 'o-1',
  customerName: 'María López',
  phone: '+53 5555-1234',
  kind: 'encargo',
  subject: 'Pieza de repuesto',
  note: 'Avisar cuando llegue',
  status: 'contactado',
  nextContactDate: '2027-01-05',
  createdAt: '2026-12-30T10:00:00Z',
  updatedAt: '2026-12-30T10:00:00Z',
};

describe('FollowUpFormDialogComponent', () => {
  let fixture: ComponentFixture<FollowUpFormDialogComponent>;
  let closeSpy: ReturnType<typeof vi.fn>;

  const create = async (data: FollowUpFormData = { followUp: null }): Promise<DialogHarness> => {
    closeSpy = vi.fn();
    await TestBed.configureTestingModule({
      imports: [FollowUpFormDialogComponent],
      providers: [
        { provide: ModalRef, useValue: { close: closeSpy } },
        { provide: MODAL_DATA, useValue: data },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(FollowUpFormDialogComponent);
    fixture.detectChanges();
    return fixture.componentInstance as unknown as DialogHarness;
  };

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('crear desde cero devuelve FollowUpInput con estado pendiente y fecha YYYY-MM-DD', async () => {
    const c = await create();
    c.form.patchValue({
      customerName: ' Juan Pérez ',
      phone: '+53 6666-4321',
      kind: 'postventa',
      status: 'contactado',
      subject: ' Camiseta ',
      note: ' Le gustó ',
      nextContactDate: new Date(2027, 0, 5),
    });

    c.submit();

    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(closeSpy.mock.calls[0][0]).toEqual({
      customerId: undefined,
      orderId: undefined,
      customerName: 'Juan Pérez',
      phone: '+53 6666-4321',
      kind: 'postventa',
      status: 'contactado',
      subject: 'Camiseta',
      note: 'Le gustó',
      nextContactDate: '2027-01-05',
    });
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Crear seguimiento');
  });

  it('precarga desde pedido/cliente y conserva customerId y orderId', async () => {
    const c = await create({
      followUp: null,
      prefill: {
        customerId: 'c-9',
        orderId: 'o-9',
        customerName: 'Ana',
        phone: '5555 1234',
        kind: 'postventa',
        subject: 'Camiseta, Pantalón',
      },
    });

    expect(c.form.controls['customerName'].value).toBe('Ana');
    expect(c.form.controls['kind'].value).toBe('postventa');
    expect(c.form.controls['subject'].value).toBe('Camiseta, Pantalón');
    expect(c.form.controls['status'].value).toBe('pendiente');

    c.submit();

    expect(closeSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: 'c-9',
        orderId: 'o-9',
        customerName: 'Ana',
        nextContactDate: undefined,
      }),
    );
  });

  it('sin cliente no cierra y muestra formError', async () => {
    const c = await create();

    c.submit();
    fixture.detectChanges();

    expect(closeSpy).not.toHaveBeenCalled();
    expect(c.formError()).toContain('El nombre del cliente es obligatorio');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'El nombre del cliente es obligatorio',
    );
  });

  it('en edición carga los datos guardados y la fecha como Date', async () => {
    const c = await create({ followUp: existing });

    expect(c.form.controls['customerName'].value).toBe('María López');
    expect(c.form.controls['phone'].value).toBe('+53 5555-1234');
    expect(c.form.controls['kind'].value).toBe('encargo');
    expect(c.form.controls['status'].value).toBe('contactado');
    expect(c.form.controls['subject'].value).toBe('Pieza de repuesto');
    expect(c.form.controls['note'].value).toBe('Avisar cuando llegue');
    const next = c.form.controls['nextContactDate'].value as Date;
    expect(next instanceof Date).toBe(true);
    expect(toIsoDate(next)).toBe('2027-01-05');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Guardar cambios');

    c.submit();

    expect(closeSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: 'c-1',
        orderId: 'o-1',
        customerName: 'María López',
        kind: 'encargo',
        status: 'contactado',
        nextContactDate: '2027-01-05',
      }),
    );
  });
});
