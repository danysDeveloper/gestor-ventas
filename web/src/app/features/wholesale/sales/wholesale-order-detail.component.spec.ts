import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { vi } from 'vitest';
import type { Channel } from '../../../core/models/channel.model';
import type {
  WholesaleOrderItem,
  WholesaleOrderWithItems,
} from '../../../core/models/wholesale.model';
import { ChannelsService } from '../../catalog/channels.service';
import { WholesaleOrderService } from '../wholesale-order.service';
import { WholesaleOrderDetailComponent } from './wholesale-order-detail.component';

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

const itemA: WholesaleOrderItem = {
  id: 'i1',
  wholesaleOrderId: 'wo1',
  offerId: 'o1',
  offerName: 'Arroz 5 libras',
  supplierId: 'sup-1',
  supplierName: 'Proveedor A',
  packageUnit: 'caja',
  unitsPerPackage: 24,
  baseUnit: 'libra',
  quantityPackages: 50,
  unitBasePrice: 4.5,
  subtotal: 5400,
  commissionAmount: 540,
  commissionCurrency: 'USD',
  createdAt: 't',
};

const itemB: WholesaleOrderItem = {
  id: 'i2',
  wholesaleOrderId: 'wo1',
  offerId: 'o2',
  offerName: 'Aceite 1L',
  supplierId: 'sup-2',
  supplierName: 'Proveedor B',
  packageUnit: 'cajas',
  unitsPerPackage: 12,
  baseUnit: 'botella',
  quantityPackages: 50,
  unitBasePrice: 10,
  subtotal: 6000,
  commissionAmount: 5000,
  commissionCurrency: 'CUP',
  createdAt: 't',
};

const anOrder = (over: Partial<WholesaleOrderWithItems> = {}): WholesaleOrderWithItems => ({
  id: 'wo1',
  customerName: 'Juan Pérez',
  customerPhone: '+53 555 1234',
  channelId: 'ch1',
  currency: 'USD',
  status: 'pending',
  notes: 'Entrega en almacén',
  subtotal: 11400,
  total: 11400,
  createdAt: '2026-03-01T10:00:00.000Z',
  updatedAt: '2026-03-01T10:00:00.000Z',
  items: [itemA, itemB],
  ...over,
});

describe('WholesaleOrderDetailComponent', () => {
  let fixture: ComponentFixture<WholesaleOrderDetailComponent>;
  let getSpy: ReturnType<typeof vi.spyOn>;
  let updateStatusSpy: ReturnType<typeof vi.spyOn>;

  const create = async (): Promise<void> => {
    await TestBed.configureTestingModule({
      imports: [WholesaleOrderDetailComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => 'wo1' } } },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(WholesaleOrderDetailComponent);
  };

  beforeEach(async () => {
    vi.restoreAllMocks();
    fireMock.mockReset();
    getSpy = vi
      .spyOn(WholesaleOrderService.prototype, 'get')
      .mockResolvedValue(anOrder());
    updateStatusSpy = vi
      .spyOn(WholesaleOrderService.prototype, 'updateStatus')
      .mockResolvedValue(anOrder({ status: 'cancelled', items: undefined as never }));
    vi.spyOn(ChannelsService.prototype, 'list').mockResolvedValue([channel]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('muestra ítems con snapshots, totales por moneda y solo las transiciones válidas', async () => {
    await create();
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load('wo1');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';
    // Cabecera y datos
    expect(text).toContain('Juan Pérez');
    expect(text).toContain('+53 555 1234');
    expect(text).toContain('Instagram');
    expect(text).toContain('USD 11,400.00');
    expect(text).toContain('Entrega en almacén');
    // Ítems con snapshots y unidades totales (quantityPackages × unitsPerPackage)
    expect(text).toContain('Arroz 5 libras');
    expect(text).toContain('Proveedor A');
    expect(text).toContain('1200');
    expect(text).toContain('USD 4.50');
    expect(text).toContain('USD 5,400.00');
    expect(text).toContain('CUP 5,000.00');
    expect(text).toContain('Aceite 1L');
    expect(text).toContain('Proveedor B');
    expect(text).toContain('600');
    // Comisiones totales agrupadas por moneda
    expect(component.commissionTotals()).toEqual([
      { currency: 'USD', amount: 540 },
      { currency: 'CUP', amount: 5000 },
    ]);
    // pending → sent_to_supplier, cancelled (no delivered/returned)
    expect(component.availableTransitions()).toEqual(['sent_to_supplier', 'cancelled']);
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('.actions button')).map(
      (b) => b.textContent?.trim(),
    );
    expect(buttons).toEqual(['Enviado a proveedor', 'Cancelado']);
  });

  it('cancelar pide confirmación y llama updateStatus; si se cancela el diálogo no llama', async () => {
    await create();
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load('wo1');

    fireMock.mockResolvedValue({ isConfirmed: false });
    await component.transition('cancelled');
    expect(updateStatusSpy).not.toHaveBeenCalled();

    fireMock.mockResolvedValue({ isConfirmed: true });
    getSpy.mockResolvedValue(anOrder({ status: 'cancelled' }));
    updateStatusSpy.mockResolvedValue(anOrder({ status: 'cancelled', items: undefined as never }));

    await component.transition('cancelled');

    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ showCancelButton: true, confirmButtonText: 'Confirmar' }),
    );
    expect(updateStatusSpy).toHaveBeenCalledWith('wo1', 'cancelled');
    expect(component.order()?.status).toBe('cancelled');
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ toast: true, icon: 'success' }),
    );
  });

  it('si la venta no existe muestra error', async () => {
    getSpy.mockResolvedValue(null);
    await create();
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load('wo1');
    fixture.detectChanges();

    expect(component.errorMessage()).toBe('Venta mayorista no encontrada.');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Venta mayorista no encontrada.',
    );
  });
});
