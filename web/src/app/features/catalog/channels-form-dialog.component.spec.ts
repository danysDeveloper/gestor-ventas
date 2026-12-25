import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { vi } from 'vitest';
import { ChannelsFormDialogComponent } from './channels-form-dialog.component';
import type { ChannelInput } from '../../core/models/channel.model';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';

describe('ChannelsFormDialogComponent', () => {
  let fixture: ComponentFixture<ChannelsFormDialogComponent>;
  let closeSpy: ReturnType<typeof vi.fn>;

  const create = async (data: unknown = null) => {
    closeSpy = vi.fn();
    await TestBed.configureTestingModule({
      imports: [ChannelsFormDialogComponent],
      providers: [
        { provide: ModalRef, useValue: { close: closeSpy } },
        { provide: MODAL_DATA, useValue: data },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ChannelsFormDialogComponent);
    fixture.detectChanges();
    return fixture.componentInstance as unknown as {
      form: FormGroup;
      submit(): void;
    };
  };

  afterEach(() => TestBed.resetTestingModule());

  it('inicializa el formulario vacío e inválido (nombre requerido)', async () => {
    const c = await create();
    expect(c.form.value).toEqual({ name: '', notes: '', active: true });
    expect(c.form.invalid).toBe(true);
    expect(c.form.controls['name'].hasError('required')).toBe(true);
  });

  it('no cierra si el formulario es inválido', async () => {
    const c = await create();
    c.submit();
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('submit cierra el diálogo con ChannelInput', async () => {
    const c = await create();
    c.form.patchValue({ name: '  Instagram  ', notes: '  ', active: false });
    c.submit();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as ChannelInput;
    expect(input).toEqual({ name: 'Instagram', notes: undefined, active: false });
  });

  it('precarga datos al editar', async () => {
    const channel = {
      id: 'c1',
      name: 'Marketplace X',
      notes: 'nota',
      active: true,
      createdAt: 't',
      updatedAt: 't',
    };
    const c = await create(channel);
    expect(c.form.value.name).toBe('Marketplace X');
    expect(c.form.value.notes).toBe('nota');
    expect(c.form.valid).toBe(true);
  });
});
