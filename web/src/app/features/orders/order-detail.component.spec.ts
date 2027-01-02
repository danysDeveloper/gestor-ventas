import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { FollowUpInput } from '../../core/follow-up';
import type { OrderWithItems } from '../../core/models/order.model';
import { ModalService } from '../../shared/ui/modal';
import { ChannelsService } from '../catalog/channels.service';
import { FollowUpFormDialogComponent } from '../follow-ups/follow-up-form-dialog.component';
import { FollowUpService } from '../follow-ups/follow-up.service';
import { OrderDetailComponent } from './order-detail.component';
import { OrderService } from './order.service';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const order: OrderWithItems = {
  id: 'o-1',
  customerId: 'c-1',
  customerName: 'María López',
  customerPhone: '+53 5555-1234',
  status: 'delivered',
  subtotal: 20,
  commissionTotal: 4,
  vales: [],
  total: 20,
  createdAt: '2026-12-30T10:00:00Z',
  updatedAt: '2026-12-30T10:00:00Z',
  items: [
    {
      id: 'i-1',
      orderId: 'o-1',
      productName: 'Camiseta',
      unitPrice: 10,
      quantity: 1,
      commissionAmount: 2,
      createdAt: '2026-12-30T10:00:00Z',
    },
    {
      id: 'i-2',
      orderId: 'o-1',
      productName: 'Pantalón',
      unitPrice: 10,
      quantity: 1,
      commissionAmount: 2,
      createdAt: '2026-12-30T10:00:00Z',
    },
  ],
};

describe('OrderDetailComponent — crear seguimiento', () => {
  let fixture: ComponentFixture<OrderDetailComponent>;
  let openSpy: ReturnType<typeof vi.spyOn>;
  let createSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    fireMock.mockReset();
    vi.spyOn(OrderService.prototype, 'get').mockResolvedValue(order);
    vi.spyOn(ChannelsService.prototype, 'list').mockResolvedValue([]);
    createSpy = vi.spyOn(FollowUpService.prototype, 'create').mockResolvedValue({
      id: 'f-1',
      customerName: 'María López',
      kind: 'postventa',
      status: 'pendiente',
      createdAt: 'c',
      updatedAt: 'u',
    });
    openSpy = vi
      .spyOn(ModalService.prototype, 'open')
      .mockReturnValue({ onClose: of(undefined) } as never);

    await TestBed.configureTestingModule({
      imports: [OrderDetailComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: { get: (key: string) => (key === 'id' ? 'o-1' : null) } },
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OrderDetailComponent);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  async function render(): Promise<HTMLElement> {
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('el botón Seguimiento precarga cliente, teléfono, tipo Postventa y los productos del pedido', async () => {
    const el = await render();

    const button = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Seguimiento'),
    ) as HTMLButtonElement;
    expect(button).toBeTruthy();

    button.click();

    expect(openSpy).toHaveBeenCalledWith(
      FollowUpFormDialogComponent,
      expect.objectContaining({
        header: 'Nuevo seguimiento',
        data: {
          followUp: null,
          prefill: {
            customerId: 'c-1',
            orderId: 'o-1',
            customerName: 'María López',
            phone: '+53 5555-1234',
            kind: 'postventa',
            subject: 'Camiseta, Pantalón',
          },
        },
      }),
    );
  });

  it('al confirmar el diálogo crea el seguimiento', async () => {
    await render();
    const input: FollowUpInput = {
      customerId: 'c-1',
      orderId: 'o-1',
      customerName: 'María López',
      kind: 'postventa',
      status: 'pendiente',
    };
    openSpy.mockReturnValue({ onClose: of(input) } as never);

    fixture.componentInstance.crearSeguimiento();
    await flush();

    expect(createSpy).toHaveBeenCalledWith(input);
    expect(fireMock).toHaveBeenCalledWith(expect.objectContaining({ toast: true, icon: 'success' }));
  });
});
