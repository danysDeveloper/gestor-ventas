import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { routes } from '../../app.routes';
import type { Scammer, ScammerInput } from '../../core/scammer';
import { ModalService } from '../../shared/ui/modal';
import { ScammerFormDialogComponent } from './scammer-form-dialog.component';
import { ScammerService } from './scammer.service';
import { ScammersComponent } from './scammers.component';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const juan: Scammer = {
  id: 'sc-1',
  name: 'Juan Pérez',
  phones: ['+53 5555-1234', '5555 1234'],
  phonesNormalized: ['55551234'],
  address: 'Calle 1, Vedado',
  details: 'No pagó la mercancía',
  reportedBy: 'Proveedor Uno',
  reportedAt: '2026-12-26',
  createdAt: '2026-12-26T10:00:00Z',
  updatedAt: '2026-12-26T10:00:00Z',
};

const pedro: Scammer = {
  id: 'sc-2',
  name: 'Pedro Gómez',
  phones: ['+53 6666-4321'],
  phonesNormalized: ['66664321'],
  reportedAt: '2026-12-20',
  createdAt: '2026-12-20T10:00:00Z',
  updatedAt: '2026-12-20T10:00:00Z',
};

describe('ScammersComponent', () => {
  let fixture: ComponentFixture<ScammersComponent>;
  let listSpy: ReturnType<typeof vi.spyOn>;
  let createSpy: ReturnType<typeof vi.spyOn>;
  let updateSpy: ReturnType<typeof vi.spyOn>;
  let removeSpy: ReturnType<typeof vi.spyOn>;
  let openSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    fireMock.mockReset();
    listSpy = vi.spyOn(ScammerService.prototype, 'list').mockResolvedValue([juan, pedro]);
    createSpy = vi.spyOn(ScammerService.prototype, 'create').mockResolvedValue(juan);
    updateSpy = vi.spyOn(ScammerService.prototype, 'update').mockResolvedValue(juan);
    removeSpy = vi.spyOn(ScammerService.prototype, 'remove').mockResolvedValue();
    openSpy = vi
      .spyOn(ModalService.prototype, 'open')
      .mockReturnValue({ onClose: of(undefined) } as never);

    await TestBed.configureTestingModule({
      imports: [ScammersComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ScammersComponent);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  const rows = (): HTMLTableRowElement[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr'));

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  it('registra la ruta hija scammers con su título', () => {
    const shell = routes.find((r) => r.path === '');
    const route = shell?.children?.find((c) => c.path === 'scammers');
    expect(route).toBeDefined();
    expect(route!.component).toBe(ScammersComponent);
    expect(route!.title).toBe('Estafadores — Gestor de Ventas');
  });

  it('lista reportes con teléfonos y fechas formateadas', async () => {
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();

    expect(rows().length).toBe(2);
    const first = rows()[0].textContent ?? '';
    expect(first).toContain('Juan Pérez');
    expect(first).toContain('+53 5555-1234');
    expect(first).toContain('5555 1234');
    expect(first).toContain('Calle 1, Vedado');
    expect(first).toContain('Proveedor Uno');
    expect(first).toContain('26/12/2026');

    const second = rows()[1].textContent ?? '';
    expect(second).toContain('Pedro Gómez');
    expect(second).toContain('+53 6666-4321');
    expect(second).toContain('20/12/2026');
  });

  it('muestra Detalles después de Reportado por, con el texto completo solo en el hint', async () => {
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();

    const headers = Array.from(el().querySelectorAll('thead th')).map((th) =>
      th.textContent?.trim(),
    );
    expect(headers).toEqual([
      'Nombre / Alias',
      'Teléfonos',
      'Dirección',
      'Reportado por',
      'Detalles',
      'Fecha',
      '',
    ]);

    const details = rows()[0].querySelector('.details-text') as HTMLElement;
    expect(details.textContent).toBe('No pagó la mercancía');
    expect(details.getAttribute('title')).toBe('No pagó la mercancía');

    // Sin detalles no hay hint: se muestra el guion.
    expect(rows()[1].querySelector('.details-text')).toBeNull();
  });

  it('el buscador filtra en vivo por nombre y por teléfono', async () => {
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();

    const search = el().querySelector('#scammers-search') as HTMLInputElement;

    search.value = 'pedro';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('Pedro Gómez');

    search.value = '+53 5555-1234';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('Juan Pérez');

    search.value = 'no-existe';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('No hay reportes');
  });

  it('«Nuevo reporte» abre el diálogo con data null, crea el reporte y recarga', async () => {
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();

    const input: ScammerInput = {
      name: 'Nuevo Estafador',
      phones: ['+53 7777-1111'],
      reportedAt: '2026-12-26',
    };
    openSpy.mockReturnValue({ onClose: of(input) } as never);

    (el().querySelector('.page-header button') as HTMLButtonElement).click();
    expect(openSpy).toHaveBeenCalledWith(
      ScammerFormDialogComponent,
      expect.objectContaining({ data: null, header: 'Nuevo reporte' }),
    );

    await flush();
    expect(createSpy).toHaveBeenCalledWith(input);
    expect(fireMock).toHaveBeenCalledWith(expect.objectContaining({ toast: true, icon: 'success' }));
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it('Editar abre el diálogo con el reporte, actualiza y recarga', async () => {
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();

    const input: ScammerInput = {
      name: 'Juan Pérez',
      phones: ['+53 5555-1234'],
      reportedAt: '2026-12-26',
    };
    openSpy.mockReturnValue({ onClose: of(input) } as never);

    (rows()[0].querySelector('button[aria-label="Editar reporte"]') as HTMLButtonElement).click();
    expect(openSpy).toHaveBeenCalledWith(
      ScammerFormDialogComponent,
      expect.objectContaining({ data: juan, header: 'Editar reporte' }),
    );

    await flush();
    expect(updateSpy).toHaveBeenCalledWith('sc-1', input);
    expect(fireMock).toHaveBeenCalledWith(expect.objectContaining({ toast: true, icon: 'success' }));
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it('Eliminar pide confirmación, llama remove si confirma y recarga', async () => {
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();

    fireMock.mockResolvedValue({ isConfirmed: false });
    await component.eliminar(juan);
    expect(removeSpy).not.toHaveBeenCalled();

    fireMock.mockResolvedValue({ isConfirmed: true });
    await component.eliminar(juan);

    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '¿Eliminar reporte?',
        text: expect.stringContaining('Juan Pérez'),
        showCancelButton: true,
        confirmButtonText: 'Eliminar',
      }),
    );
    expect(removeSpy).toHaveBeenCalledWith('sc-1');
    expect(fireMock).toHaveBeenCalledWith(expect.objectContaining({ toast: true, icon: 'success' }));
    expect(listSpy).toHaveBeenCalledTimes(2);
  });
});
