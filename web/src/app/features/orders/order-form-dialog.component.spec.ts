import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray, FormControl, FormGroup } from '@angular/forms';
import { vi } from 'vitest';
import type { Signal, WritableSignal } from '@angular/core';
import { OrderFormDialogComponent } from './order-form-dialog.component';
import { ModalRef } from '../../shared/ui/modal';
import { ProductService } from '../products/product.service';
import { CustomerService } from '../customers/customer.service';
import { ChannelsService } from '../catalog/channels.service';
import { SupplierService } from '../suppliers/supplier.service';
import { ScammerAlertService } from '../scammers/scammer-alert.service';
import type { OrderInput } from '../../core/models/order.model';
import type { Product } from '../../core/models/product.model';
import type { Customer } from '../../core/models/customer.model';
import type { Channel } from '../../core/models/channel.model';
import type { Supplier } from '../../core/models/supplier.model';

const product: Product = {
  id: 'p1',
  sku: 'SKU-1',
  name: 'Widget',
  images: [],
  price: 100,
  supplierId: 'sup1',
  supplierCost: 80,
  commissionType: 'percent',
  commissionValue: 15,
  status: 'published',
  channelIds: [],
  createdAt: 't',
  updatedAt: 't',
};

const productNoPhone: Product = {
  ...product,
  id: 'p2',
  sku: 'SKU-2',
  name: 'Nevera',
  price: 200,
  supplierId: 'sup2',
  supplierCost: 150,
};

const productSingleVale: Product = {
  ...product,
  id: 'p3',
  sku: 'SKU-3',
  name: 'TV',
  price: 50,
  supplierId: 'sup3',
  supplierCost: 40,
};

const productMixedVales: Product = {
  ...product,
  id: 'p4',
  sku: 'SKU-4',
  name: 'Radio',
  supplierId: 'sup4',
  supplierCost: undefined,
};

const productNoVales: Product = {
  ...product,
  id: 'p5',
  sku: 'SKU-5',
  name: 'Ventilador',
  supplierId: 'sup5',
};

const supplierTwoVales: Supplier = {
  id: 'sup1',
  name: 'Electro Hogar',
  phone: '+53 5555-1111',
  vales: [
    {
      title: 'Recogida',
      template: [
        'VALE: {{gestor_nombre}}',
        'Cliente: {{cliente_nombre}}',
        'Producto: {{producto}}',
        'Precio nuestro: {{precio_proveedor}}',
        'Precio gestor: {{precio_gestor}}',
        'Comisión: {{comision}}',
        'Total: {{total}}',
      ].join('\n'),
    },
    { title: 'Entrega', template: 'VALE ENTREGA para {{cliente_nombre}} en {{cliente_direccion}}' },
  ],
  createdAt: 't',
  updatedAt: 't',
};

const supplierNoPhone: Supplier = {
  id: 'sup2',
  name: 'Sin Teléfono',
  vales: [{ title: 'Recogida', template: 'Vale de {{cliente_nombre}}' }],
  createdAt: 't',
  updatedAt: 't',
};

const supplierSingleVale: Supplier = {
  id: 'sup3',
  name: 'Un Solo Vale',
  phone: '+53 5555-3333',
  vales: [{ title: 'Único', template: 'Vale único: {{cliente_nombre}} — {{cliente_ci}}' }],
  createdAt: 't',
  updatedAt: 't',
};

const supplierMixedVales: Supplier = {
  id: 'sup4',
  name: 'Uno Vacío',
  phone: '+53 5555-4444',
  vales: [
    { title: 'Con texto', template: 'Hola {{gestor_nombre}}' },
    { title: 'Vacío', template: '{{garantia}}' },
  ],
  createdAt: 't',
  updatedAt: 't',
};

const supplierNoVales: Supplier = {
  id: 'sup5',
  name: 'Sin Vales',
  phone: '+53 5555-5555',
  vales: [],
  createdAt: 't',
  updatedAt: 't',
};

const suppliers: Supplier[] = [
  supplierTwoVales,
  supplierNoPhone,
  supplierSingleVale,
  supplierMixedVales,
  supplierNoVales,
];

const customer: Customer = {
  id: 'c1',
  name: 'Ana Pérez',
  phone: '+53 5555-0000',
  address: 'Calle 1 #100',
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

interface OrderFormApi {
  form: FormGroup;
  items: FormArray<FormGroup>;
  submitting: Signal<boolean>;
  valeTexts: FormArray<FormControl<string>>;
  valeOpen: Signal<boolean>;
  valeError: Signal<string | null>;
  valeSelection: Signal<number[]>;
  valeDraft: Signal<unknown>;
  pickerQuery: WritableSignal<string>;
  pickerSupplierId: WritableSignal<string>;
  pickerProducts: Signal<Product[]>;
  addProducts(ids: readonly string[]): void;
  pickProduct(id: string, checked: boolean): void;
  isProductInOrder(id: string): boolean;
  removeItem(index: number): void;
  submit(): Promise<void>;
  openVale(): void;
  closeVale(): void;
  saveVale(): void;
  clearVale(): void;
  toggleVale(index: number, checked: boolean): void;
  onValeSupplierChange(id: string): void;
  isValeSelected(index: number): boolean;
  supplierOptions(): Supplier[];
  selectedValeSupplier(): Supplier | null;
  defaultValeValues(): Record<string, string>;
  savedValeSummary(): { supplierName: string; titles: string[] } | null;
}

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
        {
          provide: ProductService,
          useValue: {
            list: () =>
              Promise.resolve([
                product,
                productNoPhone,
                productSingleVale,
                productMixedVales,
                productNoVales,
              ]),
          },
        },
        {
          provide: CustomerService,
          useValue: { list: () => Promise.resolve([customer, customerNoPhone]) },
        },
        { provide: ChannelsService, useValue: { list: () => Promise.resolve([channel]) } },
        { provide: SupplierService, useValue: { list: () => Promise.resolve(suppliers) } },
        { provide: ScammerAlertService, useValue: { confirmIfReported: confirmSpy } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OrderFormDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.componentInstance as unknown as OrderFormApi;
  };

  /** Cliente de la lista + un ítem con el producto indicado. */
  const withItem = (c: OrderFormApi, productId = 'p1', quantity = 1): FormGroup => {
    c.form.patchValue({ customerId: 'c1' });
    c.addProducts([productId]);
    const item = c.items.at(0);
    item.patchValue({ quantity });
    return item;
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
    c.addProducts(['p1']);
    const item = c.items.at(0);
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
    expect(input.vales).toBeUndefined();
  });

  it('cliente de nombre libre: customerId undefined y customerName del input', async () => {
    const c = await create();
    c.form.patchValue({ customerId: '__free__', customerName: '  Cliente Mostrador  ' });
    c.addProducts(['p1']);
    const item = c.items.at(0);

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

    c.addProducts(['p1']);
    const item = c.items.at(0);

    await c.submit();

    expect(confirmSpy).toHaveBeenCalledWith('+53 5555-1234');
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as OrderInput;
    expect(input.customerId).toBeUndefined();
    expect(input.customerName).toBe('Cliente Mostrador');
    expect(input.customerPhone).toBe('+53 5555-1234');
  });

  it('nombre libre sin teléfono: no consulta estafadores y no envía customerPhone', async () => {
    const c = await create();
    c.form.patchValue({
      customerId: '__free__',
      customerName: 'Mostrador',
      customerPhone: '   ',
    });
    c.addProducts(['p1']);
    const item = c.items.at(0);

    await c.submit();

    expect(confirmSpy).not.toHaveBeenCalled();
    const input = closeSpy.mock.calls[0][0] as OrderInput;
    expect(input.customerPhone).toBeUndefined();
  });

  it('cliente de la lista sin teléfono: no consulta estafadores', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c2' });
    c.addProducts(['p1']);
    const item = c.items.at(0);

    await c.submit();

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('al elegir un cliente de la lista comprueba su teléfono al momento', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1' });

    expect(confirmSpy).toHaveBeenCalledWith('+53 5555-0000');
    expect(confirmSpy).toHaveBeenCalledTimes(1);
  });

  it('si cancela la alerta al elegir el cliente, revierte la selección', async () => {
    const c = await create();
    confirmSpy.mockResolvedValue(false);
    c.form.patchValue({ customerId: 'c1' });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(confirmSpy).toHaveBeenCalledWith('+53 5555-0000');
    expect(c.form.controls['customerId'].value).toBe('');
  });

  it('al salir del teléfono del cliente libre comprueba y si cancela lo limpia', async () => {
    const c = await create();
    confirmSpy.mockResolvedValue(false);
    c.form.patchValue({
      customerId: '__free__',
      customerName: 'Mostrador',
      customerPhone: '5555 1234',
    });
    fixture.detectChanges();
    const input = (fixture.nativeElement as HTMLElement).querySelector(
      '#order-customer-phone',
    ) as HTMLInputElement;
    expect(input).toBeTruthy();
    input.dispatchEvent(new Event('blur'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(confirmSpy).toHaveBeenCalledWith('5555 1234');
    expect(c.form.controls['customerPhone'].value).toBe('');
  });

  it('al salir del teléfono del cliente libre con Continuar lo mantiene y no repite al crear', async () => {
    const c = await create();
    c.form.patchValue({
      customerId: '__free__',
      customerName: 'Mostrador',
      customerPhone: '  +53 5555-1234  ',
    });
    fixture.detectChanges();
    const input = (fixture.nativeElement as HTMLElement).querySelector(
      '#order-customer-phone',
    ) as HTMLInputElement;
    input.dispatchEvent(new Event('blur'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy).toHaveBeenCalledWith('+53 5555-1234');
    expect(c.form.controls['customerPhone'].value).toBe('  +53 5555-1234  ');

    c.addProducts(['p1']);
    await c.submit();
    expect(confirmSpy).toHaveBeenCalledTimes(1);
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
    c.addProducts(['p1']);
    const item = c.items.at(0);

    await c.submit();

    expect(confirmSpy).toHaveBeenCalledWith('+53 5555-1234');
    expect(closeSpy).not.toHaveBeenCalled();
    expect(c.form.controls['customerName'].value).toBe('Cliente Mostrador');
    expect(c.form.controls['customerPhone'].value).toBe('+53 5555-1234');
    expect(c.form.controls['notes'].value).toBe('nota');
  });

  it('doble submit pendiente no duplica consulta ni cierre y deshabilita el botón', async () => {
    const c = await create();
    let resolveConfirm!: (value: boolean) => void;
    confirmSpy.mockReturnValue(new Promise<boolean>((resolve) => (resolveConfirm = resolve)));
    c.form.patchValue({
      customerId: '__free__',
      customerName: 'Mostrador',
      customerPhone: '+53 5555-1234',
    });
    c.addProducts(['p1']);
    const item = c.items.at(0);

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

  describe('selector múltiple de productos', () => {
    it('muestra el selector inline con buscador y checkboxes, sin botón Agregar productos', async () => {
      const c = await create();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(c.pickerProducts()).toHaveLength(5);
      expect(el.querySelector('#order-product-search')).toBeTruthy();
      expect(el.querySelectorAll('.product-picker input[type="checkbox"]')).toHaveLength(5);
      expect(el.textContent).not.toContain('Agregar productos');
      expect(el.querySelector('.items-section > button')).toBeNull();
    });

    it('marcar productos en el selector los agrega de una vez como ítems', async () => {
      const c = await create();
      expect(c.pickerProducts().map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);

      c.pickProduct('p1', true);
      c.pickProduct('p3', true);

      expect(c.items.length).toBe(2);
      expect(c.items.at(0).getRawValue()).toMatchObject({
        productId: 'p1',
        productName: 'Widget',
        unitPrice: 100,
        quantity: 1,
        commissionType: 'percent',
        commissionValue: 15,
      });
      expect(c.items.at(1).getRawValue()).toMatchObject({
        productId: 'p3',
        productName: 'TV',
        unitPrice: 50,
        quantity: 1,
      });
    });

    it('filtra por nombre y no duplica productos ya agregados', async () => {
      const c = await create();
      c.addProducts(['p1']);
      expect(c.isProductInOrder('p1')).toBe(true);

      c.pickerQuery.set('vent');
      expect(c.pickerProducts().map((p) => p.id)).toEqual(['p5']);

      c.pickProduct('p1', true);
      c.pickProduct('p5', true);

      expect(c.items.length).toBe(2);
      expect(c.items.at(1).getRawValue()).toMatchObject({ productId: 'p5', productName: 'Ventilador' });
    });

    it('el selector de proveedor filtra los productos por ese proveedor', async () => {
      const c = await create();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const select = el.querySelector('#order-picker-supplier') as HTMLSelectElement | null;
      expect(select).toBeTruthy();
      expect(Array.from(select!.options).map((o) => o.textContent?.trim())).toEqual([
        'Todos los proveedores',
        'Electro Hogar',
        'Sin Teléfono',
        'Un Solo Vale',
        'Uno Vacío',
        'Sin Vales',
      ]);

      c.pickerSupplierId.set('sup2');
      fixture.detectChanges();
      expect(c.pickerProducts().map((p) => p.id)).toEqual(['p2']);
      expect(el.querySelectorAll('.product-picker input[type="checkbox"]')).toHaveLength(1);

      c.pickerQuery.set('vent');
      expect(c.pickerProducts()).toEqual([]);

      c.pickerSupplierId.set('');
      expect(c.pickerProducts().map((p) => p.id)).toEqual(['p5']);
    });

    it('el pedido con los productos agregados es válido y se envía', async () => {
      const c = await create();
      c.form.patchValue({ customerId: 'c1' });
      c.addProducts(['p1', 'p3']);
      c.items.at(0).patchValue({ quantity: 2 });
      expect(c.form.valid).toBe(true);

      await c.submit();
      const input = closeSpy.mock.calls[0][0] as OrderInput;
      expect(input.items).toHaveLength(2);
      expect(input.items[0]).toMatchObject({ productId: 'p1', quantity: 2, unitPrice: 100 });
      expect(input.items[1]).toMatchObject({ productId: 'p3', quantity: 1, unitPrice: 50 });
    });
  });

  describe('vales del proveedor', () => {
    it('sin productos con proveedor el botón está deshabilitado y openVale no abre nada', async () => {
      const c = await create();
      const btn = (fixture.nativeElement as HTMLElement).querySelector(
        '.vale-section button',
      ) as HTMLButtonElement;
      expect(btn.disabled).toBe(true);

      c.openVale();
      expect(c.valeOpen()).toBe(false);
      expect(c.valeDraft()).toBeNull();
    });

    it('rellena los datos automáticos en el texto de cada vale', async () => {
      const c = await create();
      withItem(c, 'p1', 2);
      c.openVale();

      expect(c.valeOpen()).toBe(true);
      expect(c.selectedValeSupplier()?.id).toBe('sup1');
      expect(c.valeSelection()).toEqual([]); // dos vales: ninguno marcado por defecto
      expect(c.defaultValeValues()).toMatchObject({
        gestor_nombre: '',
        gestor_telefono: '',
        cliente_nombre: 'Ana Pérez',
        cliente_telefono: '+53 5555-0000',
        cliente_direccion: 'Calle 1 #100',
        producto: 'Widget x2',
        precio_proveedor: '160 USD',
        precio_gestor: '200 USD',
        comision: '30 USD',
        total: '200 USD',
        tipo_pago: 'USD',
        garantia: '',
        vuelto: '',
        mensajeria: '',
      });
      expect(c.valeTexts.length).toBe(2);
      expect(c.valeTexts.at(0).value).toBe(
        [
          'VALE: ',
          'Cliente: Ana Pérez',
          'Producto: Widget x2',
          'Precio nuestro: 160 USD',
          'Precio gestor: 200 USD',
          'Comisión: 30 USD',
          'Total: 200 USD',
        ].join('\n'),
      );
      expect(c.valeTexts.at(1).value).toBe('VALE ENTREGA para Ana Pérez en Calle 1 #100');

      fixture.detectChanges();
      const checkboxes = (fixture.nativeElement as HTMLElement).querySelectorAll(
        '.vale-options input[type="checkbox"]',
      );
      expect(checkboxes).toHaveLength(2);
    });

    it('muestra el vale en un textarea grande editable, sin campos de formulario', async () => {
      const c = await create();
      withItem(c, 'p3');
      c.openVale();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const textarea = el.querySelector('#vale-text-0') as HTMLTextAreaElement | null;
      expect(textarea).toBeTruthy();
      expect(textarea!.value).toBe('Vale único: Ana Pérez —');
      expect(el.querySelectorAll('dialog.vale-dialog:not(.picker-dialog) input')).toHaveLength(0);
      expect(el.textContent).not.toContain('Datos del gestor');
    });

    it('dos vales: exige marcar al menos uno antes de guardar', async () => {
      const c = await create();
      withItem(c);
      c.openVale();
      c.saveVale();

      expect(c.valeError()).toBe('Selecciona al menos un vale.');
      expect(c.valeDraft()).toBeNull();
      expect(c.valeOpen()).toBe(true);
    });

    it('dos vales: guarda el marcado llenado en el pedido al crearlo', async () => {
      const c = await create();
      withItem(c);
      c.openVale();
      c.toggleVale(1, true);
      c.valeTexts.at(1).setValue('VALE ENTREGA para Ana Pérez en Calle 1 #100 — Luis');
      c.saveVale();

      expect(c.valeOpen()).toBe(false);
      expect(c.valeError()).toBeNull();
      expect(c.savedValeSummary()).toEqual({
        supplierName: 'Electro Hogar',
        titles: ['Entrega'],
      });

      await c.submit();
      const input = closeSpy.mock.calls[0][0] as OrderInput;
      expect(input.vales).toEqual([
        {
          supplierId: 'sup1',
          supplierName: 'Electro Hogar',
          title: 'Entrega',
          text: 'VALE ENTREGA para Ana Pérez en Calle 1 #100 — Luis',
        },
      ]);
    });

    it('un solo vale se selecciona solo y no muestra checkbox', async () => {
      const c = await create();
      withItem(c, 'p3');
      c.openVale();

      expect(c.valeSelection()).toEqual([0]);
      expect(c.isValeSelected(0)).toBe(true);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelectorAll('.vale-options input[type="checkbox"]')).toHaveLength(0);
      expect(el.textContent).toContain('Se guardará: Único');

      c.valeTexts.at(0).setValue('Vale único: Ana Pérez — 99070108017');
      c.saveVale();
      expect(c.savedValeSummary()).toEqual({
        supplierName: 'Un Solo Vale',
        titles: ['Único'],
      });

      await c.submit();
      const input = closeSpy.mock.calls[0][0] as OrderInput;
      expect(input.vales).toEqual([
        {
          supplierId: 'sup3',
          supplierName: 'Un Solo Vale',
          title: 'Único',
          text: 'Vale único: Ana Pérez — 99070108017',
        },
      ]);
    });

    it('descarta los vales que quedan vacíos al generar los textos', async () => {
      const c = await create();
      withItem(c, 'p4');
      c.openVale();
      c.toggleVale(0, true);
      c.toggleVale(1, true);
      c.valeTexts.at(0).setValue('Hola Luis');
      c.saveVale();

      expect(c.savedValeSummary()).toEqual({
        supplierName: 'Uno Vacío',
        titles: ['Con texto'],
      });

      await c.submit();
      const input = closeSpy.mock.calls[0][0] as OrderInput;
      expect(input.vales).toEqual([
        { supplierId: 'sup4', supplierName: 'Uno Vacío', title: 'Con texto', text: 'Hola Luis' },
      ]);
    });

    it('si todos los vales marcados quedan vacíos no guarda y muestra error', async () => {
      const c = await create();
      withItem(c, 'p4');
      c.openVale();
      c.toggleVale(1, true);
      c.saveVale();

      expect(c.valeError()).toBe('El vale está vacío. Escribe el texto del vale para guardarlo.');
      expect(c.valeDraft()).toBeNull();
      expect(c.valeOpen()).toBe(true);
    });

    it('proveedor sin teléfono: igual guarda el vale llenado', async () => {
      const c = await create();
      withItem(c, 'p2');
      c.openVale();
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain(
        'no tiene teléfono guardado',
      );
      c.toggleVale(0, true);
      c.saveVale();
      expect(c.valeError()).toBeNull();
      expect(c.savedValeSummary()).toEqual({ supplierName: 'Sin Teléfono', titles: ['Recogida'] });
    });

    it('proveedor sin vales: muestra aviso', async () => {
      const c = await create();
      withItem(c, 'p5');
      c.openVale();
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Este proveedor no tiene vales guardados',
      );
      expect(c.valeSelection()).toEqual([]);
    });

    it('respeta el texto editado a mano aunque cambie el pedido', async () => {
      const c = await create();
      const item = withItem(c, 'p1');
      c.openVale();
      c.toggleVale(0, true);
      c.valeTexts.at(0).setValue('VALE ESCRITO A MANO');
      c.saveVale();

      // Cambia el pedido después de guardar el vale: cantidad 2.
      item.patchValue({ quantity: 2 });

      await c.submit();
      const input = closeSpy.mock.calls[0][0] as OrderInput;
      expect(input.vales?.map((v) => v.text)).toEqual(['VALE ESCRITO A MANO']);
    });

    it('recalcula las variables automáticas si el pedido cambia y el texto no se editó', async () => {
      const c = await create();
      const item = withItem(c, 'p1');
      c.openVale();
      c.toggleVale(0, true);
      c.saveVale();

      item.patchValue({ quantity: 2 });

      await c.submit();
      const input = closeSpy.mock.calls[0][0] as OrderInput;
      expect(input.vales?.map((v) => v.text)).toEqual([
        [
          'VALE: ',
          'Cliente: Ana Pérez',
          'Producto: Widget x2',
          'Precio nuestro: 160 USD',
          'Precio gestor: 200 USD',
          'Comisión: 30 USD',
          'Total: 200 USD',
        ].join('\n'),
      ]);
    });

    it('con varios proveedores permite elegir de cuál cargar el vale', async () => {
      const c = await create();
      withItem(c, 'p1');
      c.addProducts(['p3']);

      expect(c.supplierOptions().map((s) => s.id)).toEqual(['sup1', 'sup3']);

      c.openVale();
      expect(c.selectedValeSupplier()?.id).toBe('sup1');
      c.onValeSupplierChange('sup3');
      expect(c.valeSelection()).toEqual([0]);
      c.saveVale();
      expect(c.savedValeSummary()).toEqual({ supplierName: 'Un Solo Vale', titles: ['Único'] });

      await c.submit();
      const input = closeSpy.mock.calls[0][0] as OrderInput;
      expect(input.vales?.[0].supplierId).toBe('sup3');
      expect(input.vales?.[0].supplierName).toBe('Un Solo Vale');
    });

    it('sin vale cargado no manda vales al crear el pedido', async () => {
      const c = await create();
      withItem(c);
      await c.submit();
      const input = closeSpy.mock.calls[0][0] as OrderInput;
      expect(input.vales).toBeUndefined();
    });

    it('Quitar borra el vale guardado', async () => {
      const c = await create();
      withItem(c, 'p3');
      c.openVale();
      c.saveVale();
      expect(c.savedValeSummary()).not.toBeNull();
      c.clearVale();
      expect(c.savedValeSummary()).toBeNull();
      expect(c.valeDraft()).toBeNull();
    });
  });
});
