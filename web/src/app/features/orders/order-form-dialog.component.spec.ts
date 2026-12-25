import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray, FormGroup } from '@angular/forms';
import { vi } from 'vitest';
import { OrderFormDialogComponent } from './order-form-dialog.component';
import { ModalRef } from '../../shared/ui/modal';
import { ProductService } from '../products/product.service';
import { CustomerService } from '../customers/customer.service';
import { ChannelsService } from '../catalog/channels.service';
import type { OrderInput } from '../../core/models/order.model';
import type { Product } from '../../core/models/product.model';
import type { Customer } from '../../core/models/customer.model';
import type { Channel } from '../../core/models/channel.model';

const product: Product = {
  id: 'p1',
  sku: 'SKU-1',
  name: 'Widget',
  images: [],
  price: 100,
  commissionType: 'percent',
  commissionValue: 15,
  status: 'published',
  channelIds: [],
  createdAt: 't',
  updatedAt: 't',
};

const customer: Customer = {
  id: 'c1',
  name: 'Ana Pérez',
  createdAt: 't',
  updatedAt: 't',
};

const channel: Channel = {
  id: 'ch1',
  name: 'Instagram',
  active: true,
  createdAt: 't',
  updatedAt: 't',
};

describe('OrderFormDialogComponent', () => {
  let fixture: ComponentFixture<OrderFormDialogComponent>;
  let closeSpy: ReturnType<typeof vi.fn>;

  const create = async () => {
    closeSpy = vi.fn();
    await TestBed.configureTestingModule({
      imports: [OrderFormDialogComponent],
      providers: [
        { provide: ModalRef, useValue: { close: closeSpy } },
        { provide: ProductService, useValue: { list: () => Promise.resolve([product]) } },
        { provide: CustomerService, useValue: { list: () => Promise.resolve([customer]) } },
        { provide: ChannelsService, useValue: { list: () => Promise.resolve([channel]) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OrderFormDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.componentInstance as unknown as {
      form: FormGroup;
      items: FormArray<FormGroup>;
      addItem(): void;
      onProductSelect(item: FormGroup, productId: string): void;
      submit(): void;
    };
  };

  afterEach(() => TestBed.resetTestingModule());

  it('inicia inválido: sin cliente ni ítems', async () => {
    const c = await create();
    expect(c.form.invalid).toBe(true);
    expect(c.form.hasError('customerRequired')).toBe(true);
  });

  it('no cierra si el formulario es inválido', async () => {
    const c = await create();
    c.submit();
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('submit cierra con OrderInput válido (cliente existente)', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1', channelId: 'ch1', notes: '  entrega rápida  ' });
    c.addItem();
    const item = c.items.at(0);
    item.patchValue({ productId: 'p1' });
    c.onProductSelect(item, 'p1');
    item.patchValue({ quantity: 2 });

    expect(c.form.valid).toBe(true);
    c.submit();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as OrderInput;
    expect(input.customerId).toBe('c1');
    expect(input.customerName).toBe('Ana Pérez');
    expect(input.channelId).toBe('ch1');
    expect(input.notes).toBe('entrega rápida');
    expect(input.items).toHaveLength(1);
    expect(input.items[0]).toMatchObject({
      productId: 'p1',
      productName: 'Widget',
      unitPrice: 100,
      quantity: 2,
      commissionType: 'percent',
      commissionValue: 15,
    });
  });

  it('cliente de nombre libre: customerId undefined y customerName del input', async () => {
    const c = await create();
    c.form.patchValue({ customerId: '__free__', customerName: '  Cliente Mostrador  ' });
    c.addItem();
    const item = c.items.at(0);
    item.patchValue({ productId: 'p1' });
    c.onProductSelect(item, 'p1');

    expect(c.form.valid).toBe(true);
    c.submit();
    const input = closeSpy.mock.calls[0][0] as OrderInput;
    expect(input.customerId).toBeUndefined();
    expect(input.customerName).toBe('Cliente Mostrador');
  });

  it('nombre libre sin nombre es inválido', async () => {
    const c = await create();
    c.form.patchValue({ customerId: '__free__' });
    expect(c.form.invalid).toBe(true);
  });
});
