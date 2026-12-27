import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import type { Signal } from '@angular/core';
import { vi } from 'vitest';
import type { Customer } from '../../../core/models/customer.model';
import type {
  ImportReservationInput,
  WholesaleOffer,
} from '../../../core/models/wholesale.model';
import type { ImportReservationCalc } from '../../../core/wholesale';
import { MODAL_DATA, ModalRef } from '../../../shared/ui/modal';
import { CustomerService } from '../../customers/customer.service';
import { ScammerAlertService } from '../../scammers/scammer-alert.service';
import { WholesaleOfferService } from '../wholesale-offer.service';
import { ImportReservationFormDialogComponent } from './import-reservation-form-dialog.component';

interface DialogHarness {
  form: FormGroup;
  customers: Signal<Customer[]>;
  offers: Signal<WholesaleOffer[]>;
  formError: Signal<string | null>;
  submitting: Signal<boolean>;
  preview(): ImportReservationCalc | null;
  previewError(): string | null;
  submit(): Promise<void>;
}

const eligible: Customer = {
  id: 'c1',
  name: 'MIPYME Uno',
  phone: '+53 5555-4321',
  isMipyme: true,
  hasImportPermit: true,
  importPermitNumber: 'IMP-001',
  createdAt: 't',
  updatedAt: 't',
};

const withoutPermit: Customer = {
  id: 'c2',
  name: 'MIPYME sin permiso',
  isMipyme: true,
  hasImportPermit: false,
  createdAt: 't',
  updatedAt: 't',
};

const notMipyme: Customer = {
  id: 'c3',
  name: 'Empresa normal',
  isMipyme: false,
  hasImportPermit: true,
  createdAt: 't',
  updatedAt: 't',
};

const importOffer: WholesaleOffer = {
  id: 'imp1',
  supplierId: 'sup-1',
  supplierName: 'Proveedor Import',
  kind: 'import',
  name: 'Contenedor de arroz',
  images: [],
  status: 'active',
  priceTiers: [],
  commissionTiers: [],
  containerPriceUsd: 50000,
  commissionType: 'fixed_per_container',
  commissionFixedAmount: 500,
  commissionCurrency: 'USD',
  createdAt: 't',
  updatedAt: 't',
};

const pausedImportOffer: WholesaleOffer = {
  ...importOffer,
  id: 'imp2',
  name: 'Contenedor pausado',
  status: 'paused',
};

const normalOffer: WholesaleOffer = {
  ...importOffer,
  id: 'n1',
  kind: 'normal',
  name: 'Oferta normal',
  packageUnit: 'caja',
  unitsPerPackage: 24,
  baseUnit: 'libra',
  priceTiers: [],
  commissionType: 'percent',
  commissionPercent: 10,
};

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('ImportReservationFormDialogComponent', () => {
  let fixture: ComponentFixture<ImportReservationFormDialogComponent>;
  let closeSpy: ReturnType<typeof vi.fn>;
  let confirmSpy: ReturnType<typeof vi.fn>;

  const create = async (
    customers: Customer[] = [eligible, withoutPermit, notMipyme],
    offers: WholesaleOffer[] = [importOffer, pausedImportOffer, normalOffer],
  ): Promise<DialogHarness> => {
    closeSpy = vi.fn();
    confirmSpy = vi.fn().mockResolvedValue(true);
    await TestBed.configureTestingModule({
      imports: [ImportReservationFormDialogComponent],
      providers: [
        { provide: ModalRef, useValue: { close: closeSpy } },
        { provide: MODAL_DATA, useValue: undefined },
        { provide: CustomerService, useValue: { list: () => Promise.resolve(customers) } },
        { provide: WholesaleOfferService, useValue: { list: () => Promise.resolve(offers) } },
        { provide: ScammerAlertService, useValue: { confirmIfReported: confirmSpy } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ImportReservationFormDialogComponent);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    return fixture.componentInstance as unknown as DialogHarness;
  };

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('solo lista clientes elegibles y ofertas de importación activas', async () => {
    const c = await create();
    expect(c.customers().map((x) => x.id)).toEqual(['c1']);
    expect(c.offers().map((x) => x.id)).toEqual(['imp1']);

    const el = fixture.nativeElement as HTMLElement;
    const customerSelect = el.querySelector('#import-reservation-customer') as HTMLSelectElement;
    expect(Array.from(customerSelect.options).map((o) => o.value)).toEqual(['', 'c1']);
    const offerSelect = el.querySelector('#import-reservation-offer') as HTMLSelectElement;
    expect(Array.from(offerSelect.options).map((o) => o.value)).toEqual(['', 'imp1']);
  });

  it('sin clientes elegibles muestra aviso', async () => {
    await create([withoutPermit, notMipyme]);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('No hay clientes elegibles');
  });

  it('2 contenedores × 50,000 USD muestra total 100,000 / reserva 10,000 / saldo 90,000 / comisión 1,000 USD', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1', offerId: 'imp1', currency: 'USD', containers: 2 });

    expect(c.preview()).toEqual({
      unitPrice: 50000,
      total: 100000,
      reserveAmount: 10000,
      balanceAmount: 90000,
      commissionAmount: 1000,
      commissionCurrency: 'USD',
    });
    expect(c.previewError()).toBeNull();

    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('USD 50,000.00');
    expect(text).toContain('USD 100,000.00');
    expect(text).toContain('USD 10,000.00');
    expect(text).toContain('USD 90,000.00');
    expect(text).toContain('USD 1,000.00');
  });

  it('contenedores 0 muestra error y no cierra', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1', offerId: 'imp1', currency: 'USD', containers: 0 });

    expect(c.preview()).toBeNull();
    expect(c.previewError()).toBe('La reserva debe ser de al menos 1 contenedor');

    await c.submit();

    expect(c.formError()).toBe('La reserva debe ser de al menos 1 contenedor');
    expect(closeSpy).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('envío devuelve ImportReservationInput', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1', offerId: 'imp1', currency: 'USD', containers: 3 });

    await c.submit();

    expect(c.formError()).toBeNull();
    expect(confirmSpy).toHaveBeenCalledWith('+53 5555-4321');
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as ImportReservationInput;
    expect(input).toEqual({
      customerId: 'c1',
      offerId: 'imp1',
      currency: 'USD',
      containers: 3,
    });
  });

  it('cancelar la alerta no cierra; continuar cierra sin incluir teléfono', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1', offerId: 'imp1', currency: 'USD', containers: 1 });
    confirmSpy.mockResolvedValue(false);

    await c.submit();

    expect(confirmSpy).toHaveBeenCalledWith('+53 5555-4321');
    expect(closeSpy).not.toHaveBeenCalled();
    expect(c.form.controls['customerId'].value).toBe('c1');

    confirmSpy.mockResolvedValue(true);
    await c.submit();

    expect(closeSpy).toHaveBeenCalledTimes(1);
    const input = closeSpy.mock.calls[0][0] as ImportReservationInput;
    expect(input).toEqual({
      customerId: 'c1',
      offerId: 'imp1',
      currency: 'USD',
      containers: 1,
    });
    expect('customerPhone' in input).toBe(false);
  });

  it('doble submit pendiente no duplica consulta ni cierre y deshabilita el botón', async () => {
    const c = await create();
    c.form.patchValue({ customerId: 'c1', offerId: 'imp1', currency: 'USD', containers: 1 });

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
