import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type {
  ImportReservation,
  ImportReservationInput,
} from '../../../core/models/wholesale.model';
import { ModalService } from '../../../shared/ui/modal';
import { ImportReservationService } from '../import-reservation.service';
import { ImportReservationFormDialogComponent } from './import-reservation-form-dialog.component';
import { ImportReservationsComponent } from './import-reservations.component';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

const aReservation = (over: Partial<ImportReservation> = {}): ImportReservation => ({
  id: 'ir-1',
  customerId: 'c1',
  customerName: 'MIPYME Uno',
  offerId: 'imp1',
  offerName: 'Contenedor de arroz',
  status: 'reserved',
  currency: 'USD',
  containers: 2,
  unitPrice: 50000,
  total: 100000,
  reserveAmount: 10000,
  balanceAmount: 90000,
  createdAt: '2026-03-01T10:00:00.000Z',
  updatedAt: '2026-03-01T10:00:00.000Z',
  ...over,
});

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('ImportReservationsComponent', () => {
  let fixture: ComponentFixture<ImportReservationsComponent>;
  let createSpy: ReturnType<typeof vi.spyOn>;
  let openSpy: ReturnType<typeof vi.spyOn>;
  let navigateSpy: ReturnType<typeof vi.spyOn>;

  const reserved = aReservation({
    id: 'ir-1',
    customerName: 'MIPYME Uno',
    reservePaidAt: '2026-01-15',
  });
  const inTransit = aReservation({
    id: 'ir-2',
    customerName: 'MIPYME Dos',
    offerName: 'Contenedor de aceite',
    status: 'in_transit',
    containers: 1,
    total: 50000,
    reserveAmount: 5000,
    balanceAmount: 45000,
    reservePaidAt: '2026-02-01',
    balancePaidAt: '2026-03-02',
  });

  const rows = (): HTMLTableRowElement[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr'));

  beforeEach(async () => {
    fireMock.mockReset();
    vi.spyOn(ImportReservationService.prototype, 'list').mockResolvedValue([reserved, inTransit]);
    createSpy = vi.spyOn(ImportReservationService.prototype, 'create');
    openSpy = vi
      .spyOn(ModalService.prototype, 'open')
      .mockReturnValue({ onClose: of(undefined) } as never);
    navigateSpy = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);

    await TestBed.configureTestingModule({
      imports: [ImportReservationsComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(ImportReservationsComponent);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('lista las reservas, pinta fechas de pago o «Pendiente» y filtra por estado', async () => {
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load();
    fixture.detectChanges();

    expect(rows().length).toBe(2);
    const first = rows()[0].textContent ?? '';
    expect(first).toContain('MIPYME Uno');
    expect(first).toContain('Contenedor de arroz');
    expect(first).toContain('2');
    expect(first).toContain('USD');
    expect(first).toContain('USD 100,000.00');
    expect(first).toContain('Reservado');
    expect(first).toContain('15/01/2026');
    expect(first).toContain('Pendiente');

    const second = rows()[1].textContent ?? '';
    expect(second).toContain('En tránsito');
    expect(second).toContain('01/02/2026');
    expect(second).toContain('02/03/2026');

    component.statusFilter.set('in_transit');
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('MIPYME Dos');

    component.statusFilter.set('cancelled');
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('No hay reservas de importación');
  });

  it('Nueva reserva abre el diálogo, crea la reserva y navega al detalle', async () => {
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load();
    fixture.detectChanges();

    const input: ImportReservationInput = {
      customerId: 'c1',
      offerId: 'imp1',
      currency: 'USD',
      containers: 2,
    };
    openSpy.mockReturnValue({ onClose: of(input) } as never);
    createSpy.mockResolvedValue(aReservation({ id: 'ir-new' }));

    component.openCreate();
    expect(openSpy).toHaveBeenCalledWith(
      ImportReservationFormDialogComponent,
      expect.objectContaining({ header: 'Nueva reserva de importación' }),
    );

    await flush();

    expect(createSpy).toHaveBeenCalledWith(input);
    expect(navigateSpy).toHaveBeenCalledWith(['/wholesale/imports', 'ir-new']);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ toast: true, icon: 'success' }),
    );
  });

  it('si crear falla muestra toast de error y no navega', async () => {
    const component = fixture.componentInstance;
    fixture.detectChanges();

    const input: ImportReservationInput = {
      customerId: 'c1',
      offerId: 'imp1',
      currency: 'USD',
      containers: 2,
    };
    openSpy.mockReturnValue({ onClose: of(input) } as never);
    createSpy.mockRejectedValue(new Error('falló'));

    component.openCreate();
    await flush();

    expect(navigateSpy).not.toHaveBeenCalled();
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ toast: true, icon: 'error' }),
    );
  });
});
