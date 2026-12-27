import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AbstractControl, FormArray, FormGroup } from '@angular/forms';
import type { Signal } from '@angular/core';
import { vi } from 'vitest';
import type { Channel } from '../../../core/models/channel.model';
import type { Customer } from '../../../core/models/customer.model';
import type { Currency } from '../../../core/money';
import type { WholesaleLineCalc } from '../../../core/wholesale';
import type {
  WholesaleOffer,
  WholesaleOrderInput,
} from '../../../core/models/wholesale.model';
import { MODAL_DATA, ModalRef } from '../../../shared/ui/modal';
import { CustomerService } from '../../customers/customer.service';
import { ChannelsService } from '../../catalog/channels.service';
import { ScammerAlertService } from '../../scammers/scammer-alert.service';
import { WholesaleOfferService } from '../wholesale-offer.service';
import { WholesaleOrderFormDialogComponent } from './wholesale-order-form-dialog.component';

interface DialogHarness {
  form: FormGroup;
  items: FormArray<FormGroup>;
  formError: Signal<string | null>;
  submitting: Signal<boolean>;
  addItem(): void;
  isFreeCustomer(): boolean;
  lineFor(item: AbstractControl): { calc: WholesaleLineCalc } | { error: string };
  itemCalc(item: AbstractControl): WholesaleLineCalc | null;
  itemError(item: AbstractControl): string | null;
  subtotal(): number;
  total(): number;
  currency(): Currency;
  commissionTotals(): { currency: Currency; amount: number }[];
  submit(): Promise<void>;
}

const customer: Customer = {
  id: 'c1',
  name: 'Ana Pérez',
  phone: '+53 5555-0000',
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

/** Oferta normal con escalones 1–49 (USD 5) y 50+ (USD 4.5, sin precio CUP). */
const offerA: WholesaleOffer = {
  id: 'o1',
  supplierId: 'sup-1',
  supplierName: 'Proveedor A',
  kind: 'normal',
  name: 'Arroz 5 libras',
  images: [],
  status: 'active',
  packageUnit: 'caja',
  baseUnit: 'libra',
  unitsPerPackage: 24,
  priceTiers: [
    { id: 'pt1', offerId: 'o1', minQuantity: 1, maxQuantity: 49, priceUsd: 5, priceCup: 150 },
    { id: 'pt2', offerId: 'o1', minQuantity: 50, priceUsd: 4.5 },
  ],
  commissionTiers: [],
  commissionType: 'percent',
  commissionPercent: 10,
  createdAt: 't',
  updatedAt: 't',
};

/** Oferta normal de otro proveedor: mínimo 50 cajas, comisión fija por empaque en CUP. */
const offerB: WholesaleOffer = {
  id: 'o2',
  supplierId: 'sup-2',
  supplierName: 'Proveedor B',
  kind: 'normal',
  name: 'Aceite 1L',
  images: [],
  status: 'active',
  packageUnit: 'cajas',
  baseUnit: 'botella',
  unitsPerPackage: 12,
  priceTiers: [{ id: 'pt3', offerId: 'o2', minQuantity: 50, priceUsd: 10, priceCup: 2500 }],
  commissionTiers: [],
  commissionType: 'per_unit',
  commissionUnitBasis: 'package',
  commissionFixedAmount: 100,
  commissionCurrency: 'CUP',
  createdAt: 't',
  updatedAt: 't',
};

/** Oferta pausada e importación: no deben ofrecerse en ventas normales. */
const offerPaused: WholesaleOffer = {
  ...offerA,
  id: 'o3',
  name: 'Oferta pausada',
  status: 'paused',
};
const offerImport: WholesaleOffer = {
  ...offerA,
  id: 'o4',
  kind: 'import',
  name: 'Contenedor',
  priceTiers: [],
  commissionType: 'fixed_per_container',
};

describe('WholesaleOrderFormDialogComponent', () => {
  let fixture: ComponentFixture<WholesaleOrderFormDialogComponent>;
  let closeSpy: ReturnType<typeof vi.fn>;
  let confirmSpy: ReturnType<typeof vi.fn>;

  const create = async (offers: WholesaleOffer[] = [offerA, offerB]): Promise<DialogHarness> => {
    closeSpy = vi.fn();
    confirmSpy = vi.fn().mockResolvedValue(true);
    await TestBed.configureTestingModule({
      imports: [WholesaleOrderFormDialogComponent],
      providers: [
        { provide: ModalRef, useValue: { close: closeSpy } },
        { provide: MODAL_DATA, useValue: undefined },
        { provide: WholesaleOfferService, useValue: { list: () => Promise.resolve(offers) } },
        { provide: CustomerService, useValue: { list: () => Promise.resolve([customer]) } },
        { provide: ChannelsService, useValue: { list: () => Promise.resolve([channel]) } },
        { provide: ScammerAlertService, useValue: { confirmIfReported: confirmSpy } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(WholesaleOrderFormDialogComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    return fixture.componentInstance as unknown as DialogHarness;
  };

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('solo ofrece ofertas normales activas', async () => {
    const c = await create([offerA, offerB, offerPaused, offerImport]);
    expect(c.items.length).toBe(0);

    // Clic real en "Agregar ítem": en zoneless marca la vista para refrescar.
    const addButton = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
    ).find((b) => b.textContent?.includes('Agregar ítem'));
    expect(addButton, 'falta el botón Agregar ítem').toBeTruthy();
    addButton!.click();
    fixture.detectChanges();

    const select = (fixture.nativeElement as HTMLElement).querySelector(
      '#wholesale-item-offer-0',
    ) as HTMLSelectElement;
    expect(select, 'no se renderizó la fila de ítem').toBeTruthy();
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).toContain('o1');
    expect(values).toContain('o2');
    expect(values).not.toContain('o3');
    expect(values).not.toContain('o4');
  });

  it('50 cajas calculan subtotal y comisión con el escalón aplicable', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1' });
    c.addItem();
    const item = c.items.at(0);
    item.patchValue({ offerId: 'o1', quantityPackages: 50 });

    const line = c.lineFor(item) as { calc?: WholesaleLineCalc; error?: string };
    expect(line.error).toBeUndefined();
    expect(line.calc).toMatchObject({
      unitBasePrice: 4.5,
      unitsTotal: 1200,
      subtotal: 5400,
      commissionAmount: 540,
      commissionCurrency: 'USD',
    });
    expect(c.itemCalc(item)).toMatchObject({ subtotal: 5400 });
    expect(c.itemError(item)).toBeNull();
    expect(c.subtotal()).toBe(5400);
    expect(c.total()).toBe(5400);
    expect(c.commissionTotals()).toEqual([{ currency: 'USD', amount: 540 }]);
  });

  it('49 cajas muestran error de mínimo y submit no cierra', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1' });
    c.addItem();
    const item = c.items.at(0);
    item.patchValue({ offerId: 'o2', quantityPackages: 49 });

    expect(c.itemError(item)).toBe('La cantidad mínima de compra es 50 cajas');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'La cantidad mínima de compra es 50 cajas',
    );

    await c.submit();

    expect(c.formError()).toBe('La cantidad mínima de compra es 50 cajas');
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('venta con 2 ofertas de distinto proveedor arma items, currency y comisiones por moneda', async () => {
    const c = await create();
    c.form.patchValue({
      customerId: 'c1',
      customerPhone: '+53 555 0000',
      channelId: 'ch1',
      currency: 'USD',
      notes: '  entrega viernes  ',
    });
    c.addItem();
    c.items.at(0).patchValue({ offerId: 'o1', quantityPackages: 50 });
    c.addItem();
    c.items.at(1).patchValue({ offerId: 'o2', quantityPackages: 50 });

    expect(c.commissionTotals()).toEqual([
      { currency: 'USD', amount: 540 },
      { currency: 'CUP', amount: 5000 },
    ]);
    expect(c.subtotal()).toBe(11400);

    await c.submit();

    expect(confirmSpy).toHaveBeenCalledWith('+53 5555-0000');
    expect(c.formError()).toBeNull();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as WholesaleOrderInput;
    expect(input.customerId).toBe('c1');
    expect(input.customerName).toBe('Ana Pérez');
    // Cliente de lista: el teléfono libre no se envía.
    expect(input.customerPhone).toBeUndefined();
    expect(input.channelId).toBe('ch1');
    expect(input.currency).toBe('USD');
    expect(input.notes).toBe('entrega viernes');
    expect(input.items).toEqual([
      { offerId: 'o1', quantityPackages: 50 },
      { offerId: 'o2', quantityPackages: 50 },
    ]);
  });

  it('cambiar la moneda a una sin precio en el escalón muestra error y submit no cierra', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1', currency: 'CUP' });
    c.addItem();
    const item = c.items.at(0);
    // El escalón 50+ de offerA solo tiene precio USD.
    item.patchValue({ offerId: 'o1', quantityPackages: 50 });

    expect(c.itemError(item)).toBe('La oferta no tiene precio en CUP');

    await c.submit();

    expect(c.formError()).toBe('La oferta no tiene precio en CUP');
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('nombre libre persiste el teléfono recortado y muestra el campo solo en ese modo', async () => {
    const c = await create();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('#wholesale-order-customer-phone'),
    ).toBeNull();

    c.form.patchValue({
      customerId: '__free__',
      customerName: '  Juan Mostrador  ',
      customerPhone: '  +53 555 1234  ',
    });
    fixture.detectChanges();
    expect(c.isFreeCustomer()).toBe(true);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('#wholesale-order-customer-phone'),
    ).toBeTruthy();

    c.addItem();
    c.items.at(0).patchValue({ offerId: 'o1', quantityPackages: 50 });
    await c.submit();

    expect(confirmSpy).toHaveBeenCalledWith('+53 555 1234');
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as WholesaleOrderInput;
    expect(input.customerId).toBeUndefined();
    expect(input.customerName).toBe('Juan Mostrador');
    expect(input.customerPhone).toBe('+53 555 1234');
  });

  it('sin ítems muestra formError y no cierra', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1' });

    await c.submit();

    expect(c.formError()).toBe('Agrega al menos un ítem');
    expect(closeSpy).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('cliente de la lista: comprueba su teléfono y no envía customerPhone', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1', customerPhone: '+53 9999-0000' });
    c.addItem();
    c.items.at(0).patchValue({ offerId: 'o1', quantityPackages: 50 });

    await c.submit();

    expect(confirmSpy).toHaveBeenCalledWith('+53 5555-0000');
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as WholesaleOrderInput;
    expect(input.customerPhone).toBeUndefined();
  });

  it('nombre libre: cancelar la alerta no cierra y continuar cierra con el teléfono', async () => {
    const c = await create();
    confirmSpy.mockResolvedValue(false);
    c.form.patchValue({
      customerId: '__free__',
      customerName: 'Juan Mostrador',
      customerPhone: '  +53 555 1234  ',
    });
    c.addItem();
    c.items.at(0).patchValue({ offerId: 'o1', quantityPackages: 50 });

    await c.submit();

    expect(confirmSpy).toHaveBeenCalledWith('+53 555 1234');
    expect(closeSpy).not.toHaveBeenCalled();
    expect(c.form.controls['customerName'].value).toBe('Juan Mostrador');

    confirmSpy.mockResolvedValue(true);
    await c.submit();

    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as WholesaleOrderInput;
    expect(input.customerPhone).toBe('+53 555 1234');
  });

  it('doble submit pendiente no duplica consulta ni cierre y deshabilita el botón', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1' });
    c.addItem();
    c.items.at(0).patchValue({ offerId: 'o1', quantityPackages: 50 });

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
