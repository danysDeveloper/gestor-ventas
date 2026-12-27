import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray, FormGroup } from '@angular/forms';
import { vi } from 'vitest';
import type { Signal } from '@angular/core';
import { OrderFormDialogComponent } from './order-form-dialog.component';
import { ModalRef } from '../../shared/ui/modal';
import { ProductService } from '../products/product.service';
import { CustomerService } from '../customers/customer.service';
import { ChannelsService } from '../catalog/channels.service';
import { ScammerAlertService } from '../scammers/scammer-alert.service';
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
  phone: '+53 5555-0000',
  isMipyme: false,
  hasImportPermit: false,
  createdAt: 't',
  updatedAt: 't',
};

const customerNoPhone: Customer = {
  id: 'c2',
  name: 'Luis Sin Teléfono',
  isMipyme: false,
  hasImportPermit: false,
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
  let confirmSpy: ReturnType<typeof vi.fn>;

  const create = async () => {
    closeSpy = vi.fn();
    confirmSpy = vi.fn().mockResolvedValue(true);
    await TestBed.configureTestingModule({
      imports: [OrderFormDialogComponent],
      providers: [
        { provide: ModalRef, useValue: { close: closeSpy } },
        { provide: ProductService, useValue: { list: () => Promise.resolve([product]) } },
        {
          provide: CustomerService,
          useValue: { list: () => Promise.resolve([customer, customerNoPhone]) },
        },
        { provide: ChannelsService, useValue: { list: () => Promise.resolve([channel]) } },
        { provide: ScammerAlertService, useValue: { confirmIfReported: confirmSpy } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OrderFormDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.componentInstance as unknown as {
      form: FormGroup;
      items: FormArray<FormGroup>;
      submitting: Signal<boolean>;
      addItem(): void;
      onProductSelect(item: FormGroup, productId: string): void;
      submit(): Promise<void>;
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
    await c.submit();
    expect(closeSpy).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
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
    await c.submit();
    expect(confirmSpy).toHaveBeenCalledWith('+53 5555-0000');
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as OrderInput;
    expect(input.customerId).toBe('c1');
    expect(input.customerName).toBe('Ana Pérez');
    expect(input.customerPhone).toBeUndefined();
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
    await c.submit();
    const input = closeSpy.mock.calls[0][0] as OrderInput;
    expect(input.customerId).toBeUndefined();
    expect(input.customerName).toBe('Cliente Mostrador');
  });

  it('nombre libre sin nombre es inválido', async () => {
    const c = await create();
    c.form.patchValue({ customerId: '__free__' });
    expect(c.form.invalid).toBe(true);
  });

  it('nombre libre: muestra Teléfono (opcional), comprueba y guarda el teléfono recortado', async () => {
    const c = await create();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('#order-customer-phone')).toBeNull();

    c.form.patchValue({
      customerId: '__free__',
      customerName: '  Cliente Mostrador  ',
      customerPhone: '  +53 5555-1234  ',
    });
    fixture.detectChanges();

    const phoneInput = el.querySelector('#order-customer-phone') as HTMLInputElement | null;
    expect(phoneInput).toBeTruthy();
    expect(phoneInput!.type).toBe('tel');
    expect(phoneInput!.getAttribute('autocomplete')).toBe('off');
    expect(el.textContent).toContain('Teléfono (opcional)');

    c.addItem();
    const item = c.items.at(0);
    item.patchValue({ productId: 'p1' });
    c.onProductSelect(item, 'p1');

    await c.submit();

    expect(confirmSpy).toHaveBeenCalledWith('+53 5555-1234');
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as OrderInput;
    expect(input.customerId).toBeUndefined();
    expect(input.customerName).toBe('Cliente Mostrador');
    expect(input.customerPhone).toBe('+53 5555-1234');
  });

  it('nombre libre sin teléfono: comprueba undefined y no envía customerPhone', async () => {
    const c = await create();
    c.form.patchValue({
      customerId: '__free__',
      customerName: 'Mostrador',
      customerPhone: '   ',
    });
    c.addItem();
    const item = c.items.at(0);
    item.patchValue({ productId: 'p1' });
    c.onProductSelect(item, 'p1');

    await c.submit();

    expect(confirmSpy).toHaveBeenCalledWith(undefined);
    const input = closeSpy.mock.calls[0][0] as OrderInput;
    expect(input.customerPhone).toBeUndefined();
  });

  it('cliente de la lista sin teléfono: comprueba undefined', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c2' });
    c.addItem();
    const item = c.items.at(0);
    item.patchValue({ productId: 'p1' });
    c.onProductSelect(item, 'p1');

    await c.submit();

    expect(confirmSpy).toHaveBeenCalledWith(undefined);
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('si el usuario cancela la alerta no cierra y conserva los valores', async () => {
    const c = await create();
    confirmSpy.mockResolvedValue(false);
    c.form.patchValue({
      customerId: '__free__',
      customerName: 'Cliente Mostrador',
      customerPhone: '+53 5555-1234',
      notes: 'nota',
    });
    c.addItem();
    const item = c.items.at(0);
    item.patchValue({ productId: 'p1' });
    c.onProductSelect(item, 'p1');

    await c.submit();

    expect(confirmSpy).toHaveBeenCalledWith('+53 5555-1234');
    expect(closeSpy).not.toHaveBeenCalled();
    expect(c.form.controls['customerName'].value).toBe('Cliente Mostrador');
    expect(c.form.controls['customerPhone'].value).toBe('+53 5555-1234');
    expect(c.form.controls['notes'].value).toBe('nota');
  });

  it('doble submit pendiente no duplica consulta ni cierre y deshabilita el botón', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1' });
    c.addItem();
    const item = c.items.at(0);
    item.patchValue({ productId: 'p1' });
    c.onProductSelect(item, 'p1');

    let resolveConfirm!: (value: boolean) => void;
    confirmSpy.mockReturnValue(new Promise<boolean>((resolve) => (resolveConfirm = resolve)));

    const first = c.submit();
    const second = c.submit();
    fixture.detectChanges();
    expect(c.submitting()).toBe(true);
    const button = (fixture.nativeElement as HTMLElement).querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    resolveConfirm(true);
    await Promise.all([first, second]);
    fixture.detectChanges();

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(c.submitting()).toBe(false);
  });
});
