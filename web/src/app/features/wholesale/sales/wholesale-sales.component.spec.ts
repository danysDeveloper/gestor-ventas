import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { Channel } from '../../../core/models/channel.model';
import type {
  WholesaleOrder,
  WholesaleOrderInput,
} from '../../../core/models/wholesale.model';
import { ModalService } from '../../../shared/ui/modal';
import { ChannelsService } from '../../catalog/channels.service';
import { WholesaleOrderService } from '../wholesale-order.service';
import { WholesaleOrderFormDialogComponent } from './wholesale-order-form-dialog.component';
import { WholesaleSalesComponent } from './wholesale-sales.component';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

const channel: Channel = {
  id: 'ch1',
  name: 'Instagram',
  active: true,
  createdAt: 't',
  updatedAt: 't',
};

const anOrder = (over: Partial<WholesaleOrder> = {}): WholesaleOrder => ({
  id: 'wo-1',
  customerName: 'Juan Pérez',
  channelId: 'ch1',
  currency: 'USD',
  status: 'pending',
  subtotal: 120,
  total: 120,
  createdAt: '2026-03-01T10:00:00.000Z',
  updatedAt: '2026-03-01T10:00:00.000Z',
  ...over,
});

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('WholesaleSalesComponent', () => {
  let fixture: ComponentFixture<WholesaleSalesComponent>;
  let createSpy: ReturnType<typeof vi.spyOn>;
  let openSpy: ReturnType<typeof vi.spyOn>;
  let navigateSpy: ReturnType<typeof vi.spyOn>;

  const usdOrder = anOrder({ id: 'wo-1', customerName: 'Juan Pérez', total: 120, subtotal: 120 });
  const cupOrder = anOrder({
    id: 'wo-2',
    customerName: 'María López',
    total: 3400,
    subtotal: 3400,
    currency: 'CUP',
    status: 'delivered',
  });

  const rows = (): HTMLTableRowElement[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr'));

  beforeEach(async () => {
    fireMock.mockReset();
    vi.spyOn(WholesaleOrderService.prototype, 'list').mockResolvedValue([usdOrder, cupOrder]);
    createSpy = vi.spyOn(WholesaleOrderService.prototype, 'create');
    vi.spyOn(ChannelsService.prototype, 'list').mockResolvedValue([channel]);
    openSpy = vi
      .spyOn(ModalService.prototype, 'open')
      .mockReturnValue({ onClose: of(undefined) } as never);
    navigateSpy = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);

    await TestBed.configureTestingModule({
      imports: [WholesaleSalesComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(WholesaleSalesComponent);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('lista las ventas, filtra por estado y muestra el total con su moneda', async () => {
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load();
    fixture.detectChanges();

    expect(rows().length).toBe(2);
    const firstRow = rows()[0].textContent ?? '';
    expect(firstRow).toContain('Juan Pérez');
    expect(firstRow).toContain('USD 120.00');
    expect(firstRow).toContain('Instagram');
    expect(firstRow).toContain('Pendiente');
    expect(rows()[1].textContent).toContain('CUP 3,400.00');

    component.statusFilter.set('delivered');
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('María López');

    component.statusFilter.set('cancelled');
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('No hay ventas mayoristas');
  });

  it('Nueva venta abre el diálogo, crea la venta y navega al detalle', async () => {
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load();
    fixture.detectChanges();

    const input: WholesaleOrderInput = {
      customerName: 'Cliente Mostrador',
      currency: 'USD',
      items: [{ offerId: 'o1', quantityPackages: 50 }],
    };
    openSpy.mockReturnValue({ onClose: of(input) } as never);
    createSpy.mockResolvedValue(anOrder({ id: 'wo-new' }));

    component.openCreate();
    expect(openSpy).toHaveBeenCalledWith(
      WholesaleOrderFormDialogComponent,
      expect.objectContaining({ header: 'Nueva venta mayorista' }),
    );

    await flush();

    expect(createSpy).toHaveBeenCalledWith(input);
    expect(navigateSpy).toHaveBeenCalledWith(['/wholesale/sales', 'wo-new']);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ toast: true, icon: 'success' }),
    );
  });

  it('si crear falla muestra toast de error y no navega', async () => {
    const component = fixture.componentInstance;
    fixture.detectChanges();

    const input: WholesaleOrderInput = {
      customerName: 'Cliente Mostrador',
      currency: 'USD',
      items: [{ offerId: 'o1', quantityPackages: 50 }],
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
