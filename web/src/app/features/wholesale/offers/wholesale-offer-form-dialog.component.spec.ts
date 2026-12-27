import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray, FormGroup } from '@angular/forms';
import { vi } from 'vitest';
import type { WholesaleOffer, WholesaleOfferFormResult } from '../../../core/models/wholesale.model';
import { MODAL_DATA, ModalRef } from '../../../shared/ui/modal';
import { SupplierService } from '../../suppliers/supplier.service';
import { WholesaleOfferFormDialogComponent } from './wholesale-offer-form-dialog.component';

interface DialogHarness {
  form: FormGroup;
  priceTiers: FormArray;
  commissionTiers: FormArray;
  addPriceTier(): void;
  addCommissionTier(): void;
  submit(): void;
  onFilesSelected(event: Event): void;
  formError(): string | null;
  imageError(): string | null;
  supplierOptions(): { id: string; label: string }[];
}

describe('WholesaleOfferFormDialogComponent', () => {
  let fixture: ComponentFixture<WholesaleOfferFormDialogComponent>;
  let closeSpy: ReturnType<typeof vi.fn>;

  const create = async (data: unknown = null): Promise<DialogHarness> => {
    closeSpy = vi.fn();
    vi.spyOn(SupplierService.prototype, 'list').mockResolvedValue([]);

    await TestBed.configureTestingModule({
      imports: [WholesaleOfferFormDialogComponent],
      providers: [
        { provide: ModalRef, useValue: { close: closeSpy } },
        { provide: MODAL_DATA, useValue: data },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(WholesaleOfferFormDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.componentInstance as unknown as DialogHarness;
  };

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  const fillValidNormal = (c: DialogHarness): void => {
    c.form.patchValue({
      supplierId: 'sup-1',
      name: 'Arroz 5 libras',
      packageUnit: 'caja',
      baseUnit: 'libra',
      unitsPerPackage: 24,
      commissionType: 'percent',
      commissionPercent: 10,
    });
    c.addPriceTier();
    c.priceTiers.controls[0].patchValue({ minQuantity: 1, priceUsd: 5 });
  };

  it('cierra con input válido de oferta normal incluidos los escalones', async () => {
    const c = await create();
    fillValidNormal(c);

    c.submit();

    expect(c.formError()).toBeNull();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const result = closeSpy.mock.calls[0][0] as WholesaleOfferFormResult;
    expect(result.input).toMatchObject({
      supplierId: 'sup-1',
      kind: 'normal',
      name: 'Arroz 5 libras',
      status: 'active',
      packageUnit: 'caja',
      baseUnit: 'libra',
      unitsPerPackage: 24,
      commissionType: 'percent',
      commissionPercent: 10,
    });
    expect(result.input.priceTiers).toEqual([{ minQuantity: 1, priceUsd: 5 }]);
    expect(result.newFiles).toEqual([]);
    expect(result.removedImagePaths).toEqual([]);
  });

  it('escalones de precio con hueco muestran formError y no cierran', async () => {
    const c = await create();
    fillValidNormal(c);
    c.priceTiers.controls[0].patchValue({ minQuantity: 1, maxQuantity: 10, priceUsd: 5 });
    c.addPriceTier();
    c.priceTiers.controls[1].patchValue({ minQuantity: 12, priceUsd: 4.5 });

    c.submit();

    expect(c.formError()).toContain('contiguos');
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('importación sin precio por contenedor muestra error y no cierra', async () => {
    const c = await create();
    c.form.patchValue({
      supplierId: 'sup-1',
      name: 'Contenedor misceláneo',
      kind: 'import',
      commissionFixedAmount: 1000,
      commissionCurrency: 'USD',
    });

    c.submit();

    expect(c.formError()).toContain('precio por contenedor');
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('importación válida cierra con comisión fija por contenedor', async () => {
    const c = await create();
    c.form.patchValue({
      supplierId: 'sup-1',
      name: 'Contenedor misceláneo',
      kind: 'import',
      containerPriceUsd: 50000,
      commissionFixedAmount: 1000,
      commissionCurrency: 'USD',
    });

    c.submit();

    expect(c.formError()).toBeNull();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const result = closeSpy.mock.calls[0][0] as WholesaleOfferFormResult;
    expect(result.input.kind).toBe('import');
    expect(result.input.commissionType).toBe('fixed_per_container');
    expect(result.input.containerPriceUsd).toBe(50000);
    expect(result.input.commissionFixedAmount).toBe(1000);
    expect(result.input.commissionCurrency).toBe('USD');
  });

  it('editar mantiene el kind bloqueado y carga los escalones existentes', async () => {
    const existing: WholesaleOffer = {
      id: 'o1',
      supplierId: 'sup-9',
      supplierName: 'Proveedor retirado',
      kind: 'normal',
      name: 'Arroz 5 libras',
      images: [],
      status: 'paused',
      packageUnit: 'caja',
      unitsPerPackage: 24,
      baseUnit: 'libra',
      priceTiers: [
        { id: 'pt1', offerId: 'o1', minQuantity: 1, maxQuantity: 49, priceUsd: 5 },
        { id: 'pt2', offerId: 'o1', minQuantity: 50, priceUsd: 4.5 },
      ],
      commissionTiers: [{ id: 'ct1', offerId: 'o1', minQuantity: 1, blockSize: 50, amount: 5000 }],
      commissionType: 'fixed_min_purchase',
      commissionCurrency: 'CUP',
      createdAt: 't',
      updatedAt: 't',
    };
    const c = await create({ offer: existing, imageEntries: [] });

    expect(c.form.controls['kind'].value).toBe('normal');
    expect(c.form.controls['kind'].disabled).toBe(true);
    expect(c.priceTiers.length).toBe(2);
    expect(c.priceTiers.controls[0].value).toMatchObject({ minQuantity: 1, maxQuantity: 49, priceUsd: 5 });
    expect(c.commissionTiers.length).toBe(1);
    expect(c.supplierOptions()).toContainEqual({ id: 'sup-9', label: 'Proveedor retirado' });

    const kindSelect = (fixture.nativeElement as HTMLElement).querySelector(
      '#offer-kind',
    ) as HTMLSelectElement;
    expect(kindSelect.disabled).toBe(true);

    c.submit();

    expect(closeSpy).toHaveBeenCalledTimes(1);
    const result = closeSpy.mock.calls[0][0] as WholesaleOfferFormResult;
    expect(result.input.kind).toBe('normal');
    expect(result.input.priceTiers?.length).toBe(2);
    expect(result.input.commissionType).toBe('fixed_min_purchase');
    expect(result.input.commissionTiers?.length).toBe(1);
    expect(result.input.commissionCurrency).toBe('CUP');
  });

  it('explica qué poner en los escalones de precio con etiquetas, ayuda y ejemplos', async () => {
    const c = await create();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const section = el.querySelector('.price-tiers');
    expect(section).not.toBeNull();
    const root = section as HTMLElement;

    const hint = root.querySelector('.tier-hint')?.textContent ?? '';
    expect(hint).toContain('compra mínima');
    expect(hint).toContain('0.80 USD');

    const headers = Array.from(root.querySelectorAll('.tier-header span'))
      .map((s) => s.textContent?.trim())
      .filter(Boolean);
    expect(headers).toEqual([
      'Desde (empaques)',
      'Hasta (empaques)',
      'Precio USD / unidad base',
      'Precio CUP / unidad base',
    ]);

    const addButton = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Añadir escalón de precio'),
    );
    expect(addButton).toBeTruthy();
    addButton!.click();
    fixture.detectChanges();

    const inputs = Array.from(root.querySelectorAll('.tier-row input')) as HTMLInputElement[];
    expect(inputs.map((i) => i.placeholder)).toEqual(['Ej. 50', 'Sin límite', '0.80', '200.00']);
    expect(inputs[0].getAttribute('aria-label')).toContain('Cantidad mínima en empaques');
    expect(inputs[1].getAttribute('aria-label')).toContain('Cantidad máxima en empaques');
    expect(inputs[2].getAttribute('aria-label')).toContain('Precio en USD por unidad base');
    expect(inputs[3].getAttribute('aria-label')).toContain('Precio en CUP por unidad base');
    expect(c.priceTiers.length).toBe(1);
  });

  it('explica qué poner en los escalones de comisión (bloques por rango)', async () => {
    await create();
    const el = fixture.nativeElement as HTMLElement;

    const select = el.querySelector('#offer-commissionType') as HTMLSelectElement;
    select.value = 'fixed_min_purchase';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const section = el.querySelector('.commission-tiers');
    expect(section).not.toBeNull();
    const root = section as HTMLElement;

    const hint = root.querySelector('.tier-hint')?.textContent ?? '';
    expect(hint).toContain('bloque completo');
    expect(hint).toContain('5,000 CUP');

    const headers = Array.from(root.querySelectorAll('.tier-header span'))
      .map((s) => s.textContent?.trim())
      .filter(Boolean);
    expect(headers).toEqual([
      'Desde (empaques)',
      'Hasta (empaques)',
      'Tamaño del bloque',
      'Monto por bloque',
    ]);

    const inputs = Array.from(root.querySelectorAll('.tier-row input')) as HTMLInputElement[];
    expect(inputs.map((i) => i.placeholder)).toEqual(['Ej. 50', 'Sin límite', 'Ej. 50', 'Ej. 5000']);
  });

  it('usa el mismo scrollbar fino y pegado al borde que el formulario de productos', async () => {
    await create();
    const styles = (
      WholesaleOfferFormDialogComponent as unknown as { ɵcmp: { styles: string[] } }
    ).ɵcmp.styles
      .join('\n')
      // El compilador de Angular añade un prefijo a las custom properties
      // (%NS%): se quita para comparar con el CSS fuente.
      .replace(/%NS%/g, '')
      .replace(/\s+/g, ' ');
    expect(styles).toContain('scrollbar-width: thin');
    expect(styles).toContain('scrollbar-color: var(--color-primary) transparent');
    expect(styles).toContain('::-webkit-scrollbar');
    expect(styles).toContain('width: 4px');
    expect(styles).toContain('background: var(--color-primary)');
    expect(styles).toContain('margin-right: calc(2px - var(--space-lg))');
    expect(styles).toContain('padding-right: calc(var(--space-lg) - 6px)');
  });

  it('seleccionar más de 6 imágenes muestra imageError', async () => {
    const c = await create();

    const input = document.createElement('input');
    input.type = 'file';
    const files = Array.from(
      { length: 7 },
      (_, i) => new File(['x'], `f${i}.png`, { type: 'image/png' }),
    );
    Object.defineProperty(input, 'files', { value: files });

    c.onFilesSelected({ target: input } as unknown as Event);

    expect(c.imageError()).toContain('Máximo 6 imágenes');
  });
});
