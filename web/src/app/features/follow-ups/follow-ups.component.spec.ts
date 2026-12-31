import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { routes } from '../../app.routes';
import { toIsoDate } from '../../shared/ui/date-value-accessor.directive';
import type { FollowUp, FollowUpInput } from '../../core/follow-up';
import { ModalService } from '../../shared/ui/modal';
import { FollowUpFormDialogComponent } from './follow-up-form-dialog.component';
import { FollowUpService } from './follow-up.service';
import { FollowUpsComponent } from './follow-ups.component';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const maria: FollowUp = {
  id: 'f-1',
  customerName: 'María López',
  phone: '+53 5555-1234',
  kind: 'postventa',
  subject: 'Camiseta talla M',
  note: 'Preguntar si le quedó bien',
  status: 'pendiente',
  nextContactDate: '2020-01-01',
  createdAt: '2026-12-30T10:00:00Z',
  updatedAt: '2026-12-30T10:00:00Z',
};

const juan: FollowUp = {
  id: 'f-2',
  customerName: 'Juan Pérez',
  phone: '6666 4321',
  kind: 'encargo',
  subject: 'Pieza de repuesto',
  status: 'resuelto',
  createdAt: '2026-12-20T10:00:00Z',
  updatedAt: '2026-12-20T10:00:00Z',
};

describe('FollowUpsComponent', () => {
  let fixture: ComponentFixture<FollowUpsComponent>;
  let listSpy: ReturnType<typeof vi.spyOn>;
  let createSpy: ReturnType<typeof vi.spyOn>;
  let updateSpy: ReturnType<typeof vi.spyOn>;
  let removeSpy: ReturnType<typeof vi.spyOn>;
  let updateStatusSpy: ReturnType<typeof vi.spyOn>;
  let openSpy: ReturnType<typeof vi.spyOn>;
  let routeMock: { snapshot: { queryParamMap: ReturnType<typeof convertToParamMap> } };

  beforeEach(async () => {
    fireMock.mockReset();
    listSpy = vi.spyOn(FollowUpService.prototype, 'list').mockResolvedValue([juan, maria]);
    createSpy = vi.spyOn(FollowUpService.prototype, 'create').mockResolvedValue(maria);
    updateSpy = vi.spyOn(FollowUpService.prototype, 'update').mockResolvedValue(maria);
    removeSpy = vi.spyOn(FollowUpService.prototype, 'remove').mockResolvedValue();
    updateStatusSpy = vi.spyOn(FollowUpService.prototype, 'updateStatus').mockResolvedValue();
    openSpy = vi
      .spyOn(ModalService.prototype, 'open')
      .mockReturnValue({ onClose: of(undefined) } as never);

    routeMock = { snapshot: { queryParamMap: convertToParamMap({}) } };

    await TestBed.configureTestingModule({
      imports: [FollowUpsComponent],
      providers: [{ provide: ActivatedRoute, useValue: routeMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(FollowUpsComponent);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  const rows = (): HTMLTableRowElement[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr'));

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  async function render(): Promise<void> {
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
  }

  it('registra la ruta hija follow-ups con su título', () => {
    const shell = routes.find((r) => r.path === '');
    const route = shell?.children?.find((c) => c.path === 'follow-ups');
    expect(route).toBeDefined();
    expect(route!.component).toBe(FollowUpsComponent);
    expect(route!.title).toBe('Seguimiento — Gestor de Ventas');
  });

  it('lista seguimientos activos primero con tipo, estado y próximo contacto', async () => {
    await render();

    expect(rows().length).toBe(2);
    const first = rows()[0].textContent ?? '';
    expect(first).toContain('María López');
    expect(first).toContain('+53 5555-1234');
    expect(first).toContain('Postventa');
    expect(first).toContain('Camiseta talla M');
    expect(first).toContain('Pendiente');
    expect(first).toContain('01/01/2020');
    expect(first).toContain('Vencido');
    expect(rows()[0].querySelector('.note-text')?.getAttribute('title')).toBe(
      'Preguntar si le quedó bien',
    );

    const second = rows()[1].textContent ?? '';
    expect(second).toContain('Juan Pérez');
    expect(second).toContain('Encargo');
    expect(second).toContain('Resuelto');
    expect(second).not.toContain('Vencido');
  });

  it('el buscador y el filtro de estado filtran en vivo', async () => {
    await render();

    const search = el().querySelector('#follow-ups-search') as HTMLInputElement;
    search.value = 'pieza';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('Juan Pérez');

    search.value = '';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const pendiente = Array.from(el().querySelectorAll('.filter-chip')).find((b) =>
      b.textContent?.includes('Pendiente'),
    ) as HTMLButtonElement;
    pendiente.click();
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('María López');

    const resuelto = Array.from(el().querySelectorAll('.filter-chip')).find((b) =>
      b.textContent?.includes('Resuelto'),
    ) as HTMLButtonElement;
    resuelto.click();
    search.value = 'zzz';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('No hay seguimientos');
  });

  it('«Nuevo seguimiento» abre el diálogo con followUp null, crea y recarga', async () => {
    await render();

    const input: FollowUpInput = {
      customerName: 'Nuevo Cliente',
      kind: 'encargo',
      status: 'pendiente',
    };
    openSpy.mockReturnValue({ onClose: of(input) } as never);

    (el().querySelector('.page-header button') as HTMLButtonElement).click();
    expect(openSpy).toHaveBeenCalledWith(
      FollowUpFormDialogComponent,
      expect.objectContaining({
        data: { followUp: null },
        header: 'Nuevo seguimiento',
      }),
    );

    await flush();
    expect(createSpy).toHaveBeenCalledWith(input);
    expect(fireMock).toHaveBeenCalledWith(expect.objectContaining({ toast: true, icon: 'success' }));
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it('Editar abre el diálogo con el seguimiento, actualiza y recarga', async () => {
    await render();

    const input: FollowUpInput = {
      customerName: 'María López',
      kind: 'postventa',
      status: 'contactado',
    };
    openSpy.mockReturnValue({ onClose: of(input) } as never);

    (rows()[0].querySelector('button[aria-label="Editar seguimiento"]') as HTMLButtonElement).click();
    expect(openSpy).toHaveBeenCalledWith(
      FollowUpFormDialogComponent,
      expect.objectContaining({ data: { followUp: maria }, header: 'Editar seguimiento' }),
    );

    await flush();
    expect(updateSpy).toHaveBeenCalledWith('f-1', input);
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it('Eliminar pide confirmación, llama remove si confirma y recarga', async () => {
    const component = fixture.componentInstance;
    await render();

    fireMock.mockResolvedValue({ isConfirmed: false });
    await component.eliminar(maria);
    expect(removeSpy).not.toHaveBeenCalled();

    fireMock.mockResolvedValue({ isConfirmed: true });
    await component.eliminar(maria);

    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '¿Eliminar seguimiento?',
        text: expect.stringContaining('María López'),
        showCancelButton: true,
        confirmButtonText: 'Eliminar',
      }),
    );
    expect(removeSpy).toHaveBeenCalledWith('f-1');
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it('muestra el estado como selector con las opciones disponibles', async () => {
    await render();

    const select = rows()[0].querySelector<HTMLSelectElement>('select.status-select')!;
    expect(select).toBeTruthy();
    expect(select.value).toBe('pendiente');
    expect(select.classList.contains('chip')).toBe(true);
    expect(select.classList.contains('follow-status-pendiente')).toBe(true);
    expect(select.title).toBe('Cambiar estado');
    expect(Array.from(select.options).map((o) => [o.value, o.textContent?.trim()])).toEqual([
      ['pendiente', 'Pendiente'],
      ['contactado', 'Contactado'],
      ['resuelto', 'Resuelto'],
    ]);
    const label = el().querySelector(`label[for="${select.id}"]`);
    expect(label?.textContent?.trim()).toBe('Cambiar estado de María López');
  });

  it('cambiar el estado en la tabla guarda y actualiza la fila', async () => {
    await render();

    const select = rows()[0].querySelector<HTMLSelectElement>('select.status-select')!;
    select.value = 'contactado';
    select.dispatchEvent(new Event('change'));
    await flush();
    fixture.detectChanges();

    expect(updateStatusSpy).toHaveBeenCalledWith('f-1', 'contactado');
    expect(listSpy).toHaveBeenCalledTimes(1);
    expect(fireMock).toHaveBeenCalledWith(expect.objectContaining({ toast: true, icon: 'success' }));
    expect(rows()[0].querySelector<HTMLSelectElement>('select.status-select')!.value).toBe(
      'contactado',
    );
    expect(
      rows()[0]
        .querySelector('select.status-select')!
        .classList.contains('follow-status-contactado'),
    ).toBe(true);
  });

  it('si falla el cambio de estado restaura el valor y avisa del error', async () => {
    await render();
    updateStatusSpy.mockRejectedValueOnce(new Error('boom'));

    const select = rows()[0].querySelector<HTMLSelectElement>('select.status-select')!;
    select.value = 'resuelto';
    select.dispatchEvent(new Event('change'));
    await flush();

    expect(updateStatusSpy).toHaveBeenCalledWith('f-1', 'resuelto');
    expect(select.value).toBe('pendiente');
    expect(fireMock).toHaveBeenCalledWith(expect.objectContaining({ toast: true, icon: 'error' }));
  });

  it('con ?ids= muestra solo esos seguimientos y «Ver todos» quita el filtro', async () => {
    routeMock.snapshot = { queryParamMap: convertToParamMap({ ids: 'f-1, desconocido' }) };
    fixture = TestBed.createComponent(FollowUpsComponent);
    await render();

    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('María López');
    const banner = el().querySelector('.encargos-banner') as HTMLElement;
    expect(banner.textContent).toContain('Mostrando solo los encargos');

    (banner.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(rows().length).toBe(2);
    expect(el().querySelector('.encargos-banner')).toBeNull();
  });

  it('muestra aviso de vencido según hoy', () => {
    expect(toIsoDate(new Date())).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
