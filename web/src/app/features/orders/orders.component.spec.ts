import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import type { Order, OrderInput } from '../../core/models/order.model';
import { ModalService } from '../../shared/ui/modal';
import { ChannelsService } from '../catalog/channels.service';
import { OrderService } from './order.service';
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
  valePhone: '+53 5555-1111',
  valeMessages: ['Hola Ana'],
};

describe('OrdersComponent — vale por WhatsApp al crear el pedido', () => {
  let fixture: ComponentFixture<OrdersComponent>;
  let orderService: { list: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  let closed$: Subject<OrderInput | undefined>;
  let fakeWin: { opener: unknown; location: { href: string }; close: ReturnType<typeof vi.fn> };
  let openSpy: ReturnType<typeof vi.spyOn>;
  let navigateSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    fireMock.mockReset();
    orderService = {
      list: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
    };
    closed$ = new Subject<OrderInput | undefined>();
    fakeWin = { opener: {}, location: { href: '' }, close: vi.fn() };
    openSpy = vi.spyOn(window, 'open').mockReturnValue(fakeWin as unknown as Window);

    await TestBed.configureTestingModule({
      imports: [OrdersComponent],
      providers: [
        provideRouter([]),
        { provide: OrderService, useValue: orderService },
        { provide: ChannelsService, useValue: { list: vi.fn().mockResolvedValue([]) } },
        {
          provide: ModalService,
          useValue: { open: vi.fn().mockReturnValue({ onClose: closed$.asObservable() }) },
        },
      ],
    }).compileComponents();

    navigateSpy = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true as never);
    fixture = TestBed.createComponent(OrdersComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => vi.restoreAllMocks());

  const openCreate = () => (fixture.componentInstance as unknown as { openCreate(): void }).openCreate();

  it('abre la pestaña antes de crear el pedido y le pone la URL de wa.me al terminar', async () => {
    let resolveCreate!: (value: Order) => void;
    orderService.create.mockReturnValue(
      new Promise<Order>((resolve) => (resolveCreate = resolve)),
    );

    openCreate();
    closed$.next(orderInput);

    // Síncrono dentro del clic: la pestaña ya está abierta antes de esperar a la BD.
    expect(openSpy).toHaveBeenCalledWith('about:blank', '_blank');
    expect(fakeWin.opener).toBeNull();
    expect(orderService.create).toHaveBeenCalledWith(orderInput);

    resolveCreate({ id: 'o1' } as Order);
    await Promise.resolve();
    await Promise.resolve();

    expect(fakeWin.location.href).toBe(
      'https://wa.me/5355551111?text=' + encodeURIComponent('Hola Ana'),
    );
    expect(fakeWin.close).not.toHaveBeenCalled();
    expect(navigateSpy).toHaveBeenCalledWith(['/orders', 'o1']);
  });

  it('si falla la creación cierra la pestaña abierta, avisa y no navega', async () => {
    orderService.create.mockRejectedValue(new Error('boom'));

    openCreate();
    closed$.next(orderInput);
    await Promise.resolve();
    await Promise.resolve();

    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(fakeWin.close).toHaveBeenCalledTimes(1);
    expect(fakeWin.location.href).toBe('');
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(fireMock).toHaveBeenCalled();
  });

  it('sin vales no abre pestaña ni cambia el flujo actual', async () => {
    orderService.create.mockResolvedValue({ id: 'o2' } as Order);
    const { valePhone: _p, valeMessages: _m, ...plainInput } = orderInput;

    openCreate();
    closed$.next(plainInput);
    await Promise.resolve();
    await Promise.resolve();

    expect(openSpy).not.toHaveBeenCalled();
    expect(navigateSpy).toHaveBeenCalledWith(['/orders', 'o2']);
  });

  it('cancelar el diálogo no crea el pedido ni abre pestaña', () => {
    openCreate();
    closed$.next(undefined);

    expect(orderService.create).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
  });
});
