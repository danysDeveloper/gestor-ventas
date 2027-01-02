import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import type { OrderWithItems } from '../../core/models/order.model';
import type { OrderVale } from '../../core/vale';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';
import { OrderService } from './order.service';
import { OrderValeDialogComponent } from './order-vale-dialog.component';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

const savedVales: OrderVale[] = [
  {
    supplierId: 'sup1',
    supplierName: 'Electro Hogar',
    title: 'Recogida',
    text: ['Cliente: Ana Pérez', 'Producto: Widget x2', 'Total: 200 USD'].join('\n'),
  },
  {
    supplierId: 'sup1',
    supplierName: 'Electro Hogar',
    title: 'Entrega',
    text: 'VALE ENTREGA para Ana Pérez en Calle 1 #100',
  },
];

const order: OrderWithItems = {
  id: 'o1',
  customerId: 'c1',
  customerName: 'Ana Pérez',
  status: 'pending',
  vales: savedVales,
  subtotal: 200,
  commissionTotal: 30,
  total: 200,
  createdAt: 't',
  updatedAt: 't',
  items: [
    {
      id: 'i1',
      orderId: 'o1',
      productId: 'p1',
      productName: 'Widget',
      unitPrice: 100,
      quantity: 2,
      commissionAmount: 30,
      createdAt: 't',
    },
  ],
};

interface DialogApi {
  loading(): boolean;
  errorMessage(): string | null;
  vales(): OrderVale[];
  selection(): number[];
  error(): string | null;
  valeTexts: {
    length: number;
    at(i: number): { value: string; setValue(v: string): void };
    getRawValue(): string[];
  };
  valeLabel(vale: OrderVale): string;
  isSelected(i: number): boolean;
  toggle(i: number, checked: boolean): void;
  copy(): Promise<void>;
  close(): void;
}

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
let copied = '';
let writeText = vi.fn(async (text: string) => {
  copied = text;
});

describe('OrderValeDialogComponent', () => {
  let fixture: ComponentFixture<OrderValeDialogComponent>;
  let closeSpy: ReturnType<typeof vi.fn>;
  let orderService: { get: ReturnType<typeof vi.fn> };

  const create = async (
    orderId: string | undefined = 'o1',
    orderValue: OrderWithItems | null = order,
  ) => {
    closeSpy = vi.fn();
    orderService = { get: vi.fn().mockResolvedValue(orderValue) };
    await TestBed.configureTestingModule({
      imports: [OrderValeDialogComponent],
      providers: [
        { provide: MODAL_DATA, useValue: { orderId } },
        { provide: ModalRef, useValue: { close: closeSpy } },
        { provide: OrderService, useValue: orderService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OrderValeDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    return fixture.componentInstance as unknown as DialogApi;
  };

  beforeEach(() => {
    copied = '';
    writeText = vi.fn(async (text: string) => {
      copied = text;
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    fireMock.mockReset();
  });

  afterEach(() => {
    if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
    TestBed.resetTestingModule();
  });

  it('muestra los vales guardados en el pedido con su texto', async () => {
    const c = await create();
    expect(c.loading()).toBe(false);
    expect(c.vales()).toEqual(savedVales);
    expect(c.selection()).toEqual([0]); // dos vales: el primero marcado
    expect(c.valeLabel(savedVales[0])).toBe('Electro Hogar · Recogida');
    expect(c.valeTexts.at(0).value).toBe(savedVales[0].text);
    expect(c.valeTexts.at(1).value).toBe(savedVales[1].text);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Recogida');
  });

  it('un solo vale se marca solo y el botón Copiar copia su texto', async () => {
    const c = await create('o1', { ...order, vales: [savedVales[1]] });
    fixture.detectChanges();
    expect(c.selection()).toEqual([0]);
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.vale-options input')).toHaveLength(0);

    const button = (fixture.nativeElement as HTMLElement).querySelector('button.btn-primary') as HTMLButtonElement;
    expect(button.textContent).toContain('Copiar');

    await c.copy();
    expect(writeText).toHaveBeenCalledWith('VALE ENTREGA para Ana Pérez en Calle 1 #100');
    expect(fireMock).toHaveBeenCalledWith(expect.objectContaining({ icon: 'success', title: 'Vale copiado' }));
  });

  it('dos vales: copia los marcados (editados a mano)', async () => {
    const c = await create();
    c.toggle(1, true);
    fixture.detectChanges();
    const textarea = (fixture.nativeElement as HTMLElement).querySelector('#order-vale-text-1') as HTMLTextAreaElement | null;
    expect(textarea?.value).toBe('VALE ENTREGA para Ana Pérez en Calle 1 #100');

    c.valeTexts.at(1).setValue('  VALE EDITADO  ');
    await c.copy();
    expect(writeText).toHaveBeenCalledWith(
      `${savedVales[0].text}\n\nVALE EDITADO`,
    );
    expect(c.error()).toBeNull();
  });

  it('si no hay vales marcados muestra error y no copia', async () => {
    const c = await create();
    c.toggle(0, false);
    await c.copy();
    expect(c.error()).toBe('Selecciona al menos un vale.');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('si el texto queda vacío muestra error y no copia', async () => {
    const c = await create('o1', { ...order, vales: [savedVales[1]] });
    c.valeTexts.at(0).setValue('   ');
    await c.copy();
    expect(c.error()).toBe('El vale está vacío. Escribe el texto del vale para copiarlo.');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('si el pedido no tiene vales guardados muestra aviso', async () => {
    const c = await create('o1', { ...order, vales: [] });
    fixture.detectChanges();
    expect(c.vales()).toEqual([]);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Este pedido no tiene vales guardados',
    );
  });

  it('sin pedido encontrado muestra error', async () => {
    const c = await create('o1', null);
    expect(c.errorMessage()).toBe('No se encontró el pedido.');
  });

  it('Cancelar cierra el diálogo', async () => {
    const c = await create();
    c.close();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });
});
