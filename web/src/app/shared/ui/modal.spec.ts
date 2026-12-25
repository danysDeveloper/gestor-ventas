import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MODAL_DATA, ModalRef, ModalService } from './modal';

@Component({
  selector: 'ui-test-dialog',
  template: '<p>diálogo</p>',
})
class TestDialogComponent {
  readonly data = inject(MODAL_DATA);
  readonly ref = inject(ModalRef);
}

describe('ModalService', () => {
  let service: ModalService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ModalService);
  });

  afterEach(() => TestBed.resetTestingModule());

  it('open publica el estado con header, width y componente', () => {
    const ref = service.open(TestDialogComponent, {
      data: { id: 1 },
      header: 'Título',
      width: '520px',
    });
    const state = service.state();
    expect(state?.header).toBe('Título');
    expect(state?.width).toBe('520px');
    expect(state?.component).toBe(TestDialogComponent);
    ref.close();
  });

  it('el inyector del diálogo provee MODAL_DATA y el mismo ModalRef', () => {
    const ref = service.open(TestDialogComponent, { data: 'payload' });
    const state = service.state()!;
    expect(state.injector.get(MODAL_DATA)).toBe('payload');
    expect(state.injector.get(ModalRef)).toBe(ref);
    ref.close();
  });

  it('close emite el resultado en onClose y limpia el estado', () => {
    const ref = service.open<TestDialogComponent, string>(TestDialogComponent, {});
    const emitted: (string | undefined)[] = [];
    const sub = ref.onClose.subscribe((r) => emitted.push(r));
    ref.close('resultado');
    expect(emitted).toEqual(['resultado']);
    expect(service.state()).toBeNull();
    sub.unsubscribe();
  });

  it('dismiss emite undefined (Esc o fondo) y limpia el estado', () => {
    const ref = service.open<TestDialogComponent, string>(TestDialogComponent, {});
    const emitted: (string | undefined)[] = [];
    const sub = ref.onClose.subscribe((r) => emitted.push(r));
    service.dismiss();
    expect(emitted).toEqual([undefined]);
    expect(service.state()).toBeNull();
    sub.unsubscribe();
  });

  it('un segundo close tras el primero no vuelve a emitir', () => {
    const ref = service.open<TestDialogComponent, string>(TestDialogComponent, {});
    const emitted: (string | undefined)[] = [];
    const sub = ref.onClose.subscribe((r) => emitted.push(r));
    ref.close('primero');
    ref.close('segundo');
    expect(emitted).toEqual(['primero']);
    sub.unsubscribe();
  });

  it('open reemplaza un diálogo ya abierto', () => {
    const first = service.open(TestDialogComponent, { header: 'uno' });
    const second = service.open(TestDialogComponent, { header: 'dos' });
    expect(service.state()?.header).toBe('dos');
    first.close();
    second.close();
    expect(service.state()).toBeNull();
  });
});
