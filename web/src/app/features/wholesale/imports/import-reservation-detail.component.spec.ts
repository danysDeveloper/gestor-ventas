import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { vi } from 'vitest';
import type { ImportReservation } from '../../../core/models/wholesale.model';
import { toIsoDate } from '../../../shared/ui/date-value-accessor.directive';
import { ImportReservationService } from '../import-reservation.service';
import { ImportReservationDetailComponent } from './import-reservation-detail.component';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const aReservation = (over: Partial<ImportReservation> = {}): ImportReservation => ({
  id: 'ir1',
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

describe('ImportReservationDetailComponent', () => {
  let fixture: ComponentFixture<ImportReservationDetailComponent>;
  let getSpy: ReturnType<typeof vi.spyOn>;
  let updateStatusSpy: ReturnType<typeof vi.spyOn>;
  let setReservePaidSpy: ReturnType<typeof vi.spyOn>;
  let setBalancePaidSpy: ReturnType<typeof vi.spyOn>;

  const create = async (): Promise<void> => {
    await TestBed.configureTestingModule({
      imports: [ImportReservationDetailComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => 'ir1' } } },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ImportReservationDetailComponent);
  };

  const actionButtons = (): string[] =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.actions button'),
    ).map((b) => b.textContent?.trim() ?? '');

  beforeEach(() => {
    vi.restoreAllMocks();
    fireMock.mockReset();
    fireMock.mockResolvedValue({ isConfirmed: true });
    getSpy = vi
      .spyOn(ImportReservationService.prototype, 'get')
      .mockResolvedValue(aReservation());
    updateStatusSpy = vi
      .spyOn(ImportReservationService.prototype, 'updateStatus')
      .mockResolvedValue(aReservation({ status: 'cancelled' }));
    setReservePaidSpy = vi
      .spyOn(ImportReservationService.prototype, 'setReservePaidDate')
      .mockResolvedValue(aReservation({ reservePaidAt: '2026-03-15' }));
    setBalancePaidSpy = vi
      .spyOn(ImportReservationService.prototype, 'setBalancePaidDate')
      .mockResolvedValue(aReservation({ balancePaidAt: '2026-04-05' }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('en reserved ofrece «En tránsito» y «Cancelar» y pinta pagos pendientes con fecha de hoy', async () => {
    await create();
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load('ir1');
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';
    expect(text).toContain('MIPYME Uno');
    expect(text).toContain('Contenedor de arroz');
    expect(text).toContain('USD 50,000.00');
    expect(text).toContain('USD 100,000.00');
    expect(text).toContain('USD 10,000.00');
    expect(text).toContain('USD 90,000.00');
    expect(text).toContain('Reservado');
    expect(text).toContain('Marcar pagado');
    expect(text).not.toContain('Marcar pendiente');

    expect(component.availableTransitions()).toEqual(['in_transit', 'cancelled']);
    expect(actionButtons()).toEqual(['En tránsito', 'Cancelar']);

    const today = toIsoDate(new Date());
    const reserveInput = el.querySelector('#import-reserve-paid-date') as HTMLInputElement;
    const balanceInput = el.querySelector('#import-balance-paid-date') as HTMLInputElement;
    expect(reserveInput.value).toBe(today);
    expect(balanceInput.value).toBe(today);
  });

  it('en in_transit no ofrece «Cancelar» y muestra la fecha pagada con «Marcar pendiente»', async () => {
    getSpy.mockResolvedValue(aReservation({ status: 'in_transit', reservePaidAt: '2026-01-15' }));
    await create();
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load('ir1');
    fixture.detectChanges();

    expect(component.availableTransitions()).toEqual(['arrived']);
    expect(actionButtons()).toEqual(['Llegó al puerto']);

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).not.toContain('Cancelar');
    expect(text).toContain('15/01/2026');
    expect(text).toContain('Marcar pendiente');
    expect(text).toContain('Marcar pagado');
  });

  it('marcar pagado la reserva llama setReservePaidDate con la fecha ISO y recarga', async () => {
    await create();
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load('ir1');

    component.reserveDate.set(new Date(2026, 2, 15));
    getSpy.mockResolvedValue(aReservation({ reservePaidAt: '2026-03-15' }));

    await component.markReservePaid();
    fixture.detectChanges();

    expect(setReservePaidSpy).toHaveBeenCalledWith('ir1', '2026-03-15');
    expect(component.reservation()?.reservePaidAt).toBe('2026-03-15');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('15/03/2026');
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ toast: true, icon: 'success' }),
    );
  });

  it('marcar pagado el saldo y marcar pendiente ambos pagos usan su método del servicio', async () => {
    await create();
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load('ir1');

    component.balanceDate.set(new Date(2026, 3, 5));
    await component.markBalancePaid();
    expect(setBalancePaidSpy).toHaveBeenCalledWith('ir1', '2026-04-05');

    await component.markReservePending();
    expect(setReservePaidSpy).toHaveBeenLastCalledWith('ir1', null);

    await component.markBalancePending();
    expect(setBalancePaidSpy).toHaveBeenLastCalledWith('ir1', null);
  });

  it('cancelar pide confirmación; si se cancela el diálogo no llama y si confirma llama updateStatus', async () => {
    await create();
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load('ir1');

    fireMock.mockResolvedValue({ isConfirmed: false });
    await component.transition('cancelled');
    expect(updateStatusSpy).not.toHaveBeenCalled();

    fireMock.mockResolvedValue({ isConfirmed: true });
    getSpy.mockResolvedValue(aReservation({ status: 'cancelled' }));
    updateStatusSpy.mockResolvedValue(aReservation({ status: 'cancelled' }));

    await component.transition('cancelled');

    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ showCancelButton: true, confirmButtonText: 'Confirmar' }),
    );
    expect(updateStatusSpy).toHaveBeenCalledWith('ir1', 'cancelled');
    expect(component.reservation()?.status).toBe('cancelled');
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ toast: true, icon: 'success' }),
    );
  });

  it('cancelar con error del servicio muestra el mensaje', async () => {
    const message = 'No se puede cancelar: la comisión ya está cobrada. Desmárcala primero.';
    updateStatusSpy.mockRejectedValue(new Error(message));
    await create();
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load('ir1');
    await component.transition('cancelled');
    fixture.detectChanges();

    expect(component.actionError()).toBe(message);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(message);
    expect(component.reservation()?.status).toBe('reserved');
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ toast: true, icon: 'error' }),
    );
  });

  it('si la reserva no existe muestra error', async () => {
    getSpy.mockResolvedValue(null);
    await create();
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load('ir1');
    fixture.detectChanges();

    expect(component.errorMessage()).toBe('Reserva de importación no encontrada.');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Reserva de importación no encontrada.',
    );
  });
});
