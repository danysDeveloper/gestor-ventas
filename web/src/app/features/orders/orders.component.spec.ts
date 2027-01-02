import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import type { Order, OrderInput } from '../../core/models/order.model';
import { ModalService } from '../../shared/ui/modal';
import { ChannelsService } from '../catalog/channels.service';
import { OrderService } from './order.service';
import { OrderValeDialogComponent } from './order-vale-dialog.component';
import { OrdersComponent } from './orders.component';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

const orderInput: OrderInput = {
  customerName: 'Ana',
  items: [
    {
      productName: 'Widget',
      unitPrice: 100,
      quantity: 1,
      commissionType: 'percent',
      commissionValue: 15,
    },
  ],
};

const existingOrder: Order = {
  id: '0f1e2d3c-aaaa-bbbb-cccc-1234567890ab',
  customerName: 'Ana',
  status: 'pending',
  vales: [
    {
      supplierId: 'sup1',
      supplierName: 'Electro Hogar',
      title: 'Recogida',
      text: 'Vale de Ana',
    },
  ],
  subtotal: 100,
  commissionTotal: 15,
  total: 100,
  createdAt: '2026-12-31T12:00:00Z',
  updatedAt: '2026-12-31T12:00:00Z',
};

const orderWithoutVale: Order = { ...existingOrder, id: '11111111-2222-3333-4444-555555555555', vales: [] };

describe('OrdersComponent — crear pedido sin WhatsApp automático y copiar vale', () => {
  let fixture: ComponentFixture<OrdersComponent>;
  let orderService: {
    list: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  let modalOpen: ReturnType<typeof vi.fn>;
  let closed$: Subject<OrderInput | undefined>;
  let openSpy: ReturnType<typeof vi.spyOn>;
  let navigateSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    fireMock.mockReset();
    orderService = {
      list: vi.fn().mockResolvedValue([existingOrder]),
      create: vi.fn(),
    };
    closed$ = new Subject<OrderInput | undefined>();
    openSpy = vi.spyOn(window, 'open');
    modalOpen = vi.fn().mockReturnValue({ onClose: closed$.asObservable() });

    await TestBed.configureTestingModule({
      imports: [OrdersComponent],
      providers: [
        provideRouter([]),
        { provide: OrderService, useValue: orderService },
        { provide: ChannelsService, useValue: { list: vi.fn().mockResolvedValue([]) } },
        { provide: ModalService, useValue: { open: modalOpen } },
      ],
    }).compileComponents();

    navigateSpy = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true as never);
    fixture = TestBed.createComponent(OrdersComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  });

  afterEach(() => vi.restoreAllMocks());

  const openCreate = () => (fixture.componentInstance as unknown as { openCreate(): void }).openCreate();

  it('crea el pedido y navega al detalle sin abrir WhatsApp', async () => {
    orderService.create.mockResolvedValue({ id: 'o1' } as Order);

    openCreate();
    closed$.next(orderInput);
    await Promise.resolve();
    await Promise.resolve();

    expect(openSpy).not.toHaveBeenCalled();
    expect(orderService.create).toHaveBeenCalledWith(orderInput);
    expect(navigateSpy).toHaveBeenCalledWith(['/orders', 'o1']);
  });

  it('si falla la creación avisa y no navega', async () => {
    orderService.create.mockRejectedValue(new Error('boom'));

    openCreate();
    closed$.next(orderInput);
    await Promise.resolve();
    await Promise.resolve();

    expect(openSpy).not.toHaveBeenCalled();
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(fireMock).toHaveBeenCalled();
  });

  it('cancelar el diálogo no crea el pedido', () => {
    openCreate();
    closed$.next(undefined);

    expect(orderService.create).not.toHaveBeenCalled();
  });

  it('openVale abre el diálogo «Copiar vale» con el id del pedido', () => {
    fixture.componentInstance.openVale(existingOrder);

    expect(modalOpen).toHaveBeenCalledWith(OrderValeDialogComponent, {
      data: { orderId: existingOrder.id },
      header: 'Copiar vale',
      width: '680px',
    });
  });

  it('la columna de acciones tiene el botón «Copiar vale» y lo abre al pulsar', () => {
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector(
      'button[title="Copiar vale"]',
    ) as HTMLButtonElement | null;
    expect(button).toBeTruthy();
    expect(button!.getAttribute('aria-label')).toBe('Copiar vale');

    button!.click();
    fixture.detectChanges();

    expect(modalOpen).toHaveBeenCalledWith(
      OrderValeDialogComponent,
      expect.objectContaining({ data: { orderId: existingOrder.id } }),
    );
  });

  it('no muestra «Copiar vale» en pedidos sin vales guardados', async () => {
    orderService.list.mockResolvedValue([orderWithoutVale]);
    await fixture.componentInstance.load();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('button[title="Copiar vale"]')).toBeNull();
    expect(fixture.componentInstance.hasVale(orderWithoutVale)).toBe(false);
    expect(fixture.componentInstance.hasVale(existingOrder)).toBe(true);
  });
});
