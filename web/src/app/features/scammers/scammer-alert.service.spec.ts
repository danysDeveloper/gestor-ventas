import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Scammer } from '../../core/scammer';
import { ScammerAlertService } from './scammer-alert.service';
import { ScammerService } from './scammer.service';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

const juan: Scammer = {
  id: 'sc-1',
  name: 'Juan Pérez',
  phones: ['+53 5555-1234'],
  phonesNormalized: ['55551234'],
  address: 'Calle 1',
  details: 'No pagó',
  reportedBy: 'Proveedor Uno',
  reportedAt: '2026-12-26',
  createdAt: '2026-12-26T10:00:00Z',
  updatedAt: '2026-12-26T10:00:00Z',
};

describe('ScammerAlertService', () => {
  let service: ScammerAlertService;
  let findSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fireMock.mockReset();
    findSpy = vi.fn().mockResolvedValue([]);
    TestBed.configureTestingModule({
      providers: [
        ScammerAlertService,
        { provide: ScammerService, useValue: { findByPhones: findSpy } },
      ],
    });
    service = TestBed.inject(ScammerAlertService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('sin teléfono, vacío o inválido devuelve true sin consultar', async () => {
    for (const phone of [undefined, null, '', '   ', '12', 'abc']) {
      await expect(service.confirmIfReported(phone)).resolves.toBe(true);
    }
    expect(findSpy).not.toHaveBeenCalled();
  });

  it('sin coincidencias devuelve true y no muestra alerta', async () => {
    findSpy.mockResolvedValue([]);

    await expect(service.confirmIfReported('+53 5555-1234')).resolves.toBe(true);
    expect(findSpy).toHaveBeenCalledWith(['+53 5555-1234']);
    expect(fireMock).not.toHaveBeenCalled();
  });

  it('con coincidencia y Continuar devuelve true y muestra la alerta', async () => {
    findSpy.mockResolvedValue([juan]);
    fireMock.mockResolvedValue({ isConfirmed: true });

    await expect(service.confirmIfReported('5555 1234')).resolves.toBe(true);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        icon: 'warning',
        title: 'Teléfono reportado como estafador',
        showCancelButton: true,
      }),
    );
  });

  it('con coincidencia y Cancelar devuelve false', async () => {
    findSpy.mockResolvedValue([juan]);
    fireMock.mockResolvedValue({ isConfirmed: false, isDismissed: true });

    await expect(service.confirmIfReported('5555 1234')).resolves.toBe(false);
  });

  it('si la consulta falla registra el error, avisa con toast y deja continuar', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    findSpy.mockRejectedValue(new Error('offline'));

    await expect(service.confirmIfReported('5555 1234')).resolves.toBe(true);
    expect(consoleError).toHaveBeenCalled();
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        toast: true,
        icon: 'error',
        title: 'No se pudo comprobar la lista de estafadores',
      }),
    );
  });
});
