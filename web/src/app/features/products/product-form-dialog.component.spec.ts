import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';
import { vi } from 'vitest';
import { ProductFormDialogComponent } from './product-form-dialog.component';
import { ProductService } from './product.service';
import { SupplierService } from '../suppliers/supplier.service';
import { ChannelsService } from '../catalog/channels.service';
import type { ProductFormResult } from '../../core/models/product.model';

describe('ProductFormDialogComponent', () => {
  let fixture: ComponentFixture<ProductFormDialogComponent>;
  let closeSpy: ReturnType<typeof vi.fn>;

  const create = async (product: unknown = null) => {
    closeSpy = vi.fn();
    await TestBed.configureTestingModule({
      imports: [ProductFormDialogComponent],
      providers: [
        { provide: ModalRef, useValue: { close: closeSpy } },
        { provide: MODAL_DATA, useValue: { product } },
        { provide: SupplierService, useValue: { list: () => Promise.resolve([]) } },
        { provide: ChannelsService, useValue: { list: () => Promise.resolve([]) } },
        {
          provide: ProductService,
          useValue: { imageEntries: () => Promise.resolve([]) },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ProductFormDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.componentInstance as unknown as {
      form: FormGroup;
      submit(): void;
      selectedChannelIds: { (): Set<string> };
    };
  };

  afterEach(() => TestBed.resetTestingModule());

  it('inicializa el formulario e inválido (sku y nombre requeridos)', async () => {
    const c = await create();
    expect(c.form.invalid).toBe(true);
    expect(c.form.controls['sku'].hasError('required')).toBe(true);
    expect(c.form.controls['name'].hasError('required')).toBe(true);
    expect(c.form.controls['price'].hasError('required')).toBe(true);
    expect(c.form.controls['commissionValue'].hasError('required')).toBe(true);
  });

  it('no cierra si el formulario es inválido', async () => {
    const c = await create();
    c.submit();
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('submit cierra con ProductFormResult válido', async () => {
    const c = await create();
    c.form.patchValue({
      sku: 'SKU-1',
      name: 'Producto',
      price: 100,
      commissionType: 'percent',
      commissionValue: 15,
      status: 'published',
    });
    c.submit();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const result = closeSpy.mock.calls[0][0] as ProductFormResult;
    expect(result.input).toMatchObject({
      sku: 'SKU-1',
      name: 'Producto',
      price: 100,
      commissionType: 'percent',
      commissionValue: 15,
      status: 'published',
      channelIds: [],
    });
    expect(result.newFiles).toEqual([]);
    expect(result.removedImagePaths).toEqual([]);
  });

  it('rechaza comisión negativa vía validadores', async () => {
    const c = await create();
    c.form.patchValue({
      sku: 'S',
      name: 'N',
      price: 1,
      commissionValue: -5,
    });
    expect(c.form.controls['commissionValue'].hasError('min')).toBe(true);
    expect(c.form.invalid).toBe(true);
  });

  it('precarga datos al editar un producto', async () => {
    const product = {
      id: 'p1',
      sku: 'OLD',
      name: 'Viejo',
      description: 'desc',
      images: [],
      price: 50,
      supplierId: 'sup-1',
      supplierCost: 20,
      commissionType: 'fixed' as const,
      commissionValue: 8,
      stock: 3,
      status: 'paused' as const,
      channelIds: ['ch-1'],
      createdAt: 't',
      updatedAt: 't',
    };
    const c = await create(product);
    expect(c.form.value).toMatchObject({
      sku: 'OLD',
      name: 'Viejo',
      price: 50,
      commissionType: 'fixed',
      commissionValue: 8,
      stock: 3,
      status: 'paused',
      supplierId: 'sup-1',
    });
    expect(c.selectedChannelIds()).toEqual(new Set(['ch-1']));
  });
});
