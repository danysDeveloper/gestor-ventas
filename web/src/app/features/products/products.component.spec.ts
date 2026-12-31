import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '../../core/models/product.model';
import { ModalService } from '../../shared/ui/modal';
import { ProductPublicationDialogComponent } from './product-publication-dialog.component';
import { ProductService } from './product.service';
import { ProductsComponent } from './products.component';
import { SupplierService } from '../suppliers/supplier.service';
import { FollowUpService } from '../follow-ups/follow-up.service';
import type { FollowUp } from '../../core/follow-up';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

const originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
const originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');

/** Dos macrotareas: deja resolver promesas y ejecutar los timers de revocación de URLs. */
const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
};

const product: Product = {
  id: 'p1',
  sku: 'PRO-0001',
  name: 'Batería LiFePO4',
  description: 'Disponible.',
  images: ['p1/a.jpg', 'p1/b.png'],
  price: 1450,
  commissionType: 'percent',
  commissionValue: 10,
  status: 'published',
  channelIds: [],
  createdAt: 't',
  updatedAt: 't',
};

describe('ProductsComponent', () => {
  let fixture: ComponentFixture<ProductsComponent>;
  let listMock: ReturnType<typeof vi.fn>;
  let imageBlobMock: ReturnType<typeof vi.fn>;
  let updateStatusMock: ReturnType<typeof vi.fn>;
  let createMock: ReturnType<typeof vi.fn>;
  let followUpListMock: ReturnType<typeof vi.fn>;
  let navigateSpy: ReturnType<typeof vi.spyOn>;
  let openMock: ReturnType<typeof vi.fn>;
  let downloadNames: string[];
  let clickSpy: ReturnType<typeof vi.spyOn>;

  const create = async (products: Product[] = [product]): Promise<void> => {
    listMock.mockResolvedValue(products);
    await TestBed.configureTestingModule({
      imports: [ProductsComponent],
      providers: [
        provideRouter([]),
        {
          provide: ProductService,
          useValue: {
            list: listMock,
            imageEntriesForPaths: vi.fn().mockResolvedValue([]),
            imageBlob: imageBlobMock,
            updateStatus: updateStatusMock,
            create: createMock,
          },
        },
        { provide: SupplierService, useValue: { list: vi.fn().mockResolvedValue([]) } },
        { provide: FollowUpService, useValue: { list: followUpListMock } },
        { provide: ModalService, useValue: { open: openMock } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ProductsComponent);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
  };

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  const actionButtons = (): HTMLButtonElement[] =>
    Array.from(
      el().querySelectorAll<HTMLButtonElement>('tbody tr:first-child .actions-col button'),
    );

  const copyButton = (): HTMLButtonElement => actionButtons()[0];
  const downloadButton = (): HTMLButtonElement => actionButtons()[1];
  const statusSelect = (): HTMLSelectElement =>
    el().querySelector<HTMLSelectElement>('tbody tr:first-child select.status-select')!;
  const labelText = (select: HTMLSelectElement): string =>
    (el().querySelector(`label[for="${select.id}"]`)?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();

  beforeEach(() => {
    fireMock.mockReset();
    downloadNames = [];
    listMock = vi.fn().mockResolvedValue([product]);
    imageBlobMock = vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }));
    updateStatusMock = vi.fn().mockResolvedValue(undefined);
    createMock = vi.fn().mockResolvedValue({ ...product, id: 'p-new', name: 'Nano Loco AC' });
    followUpListMock = vi.fn().mockResolvedValue([]);
    navigateSpy = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
    openMock = vi.fn(() => ({ onClose: () => of(undefined) }));
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:mock-url'),
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(),
      configurable: true,
      writable: true,
    });
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadNames.push(this.download);
    });
  });

  afterEach(() => {
    clickSpy.mockRestore();
    navigateSpy.mockRestore();
    if (originalCreate) Object.defineProperty(URL, 'createObjectURL', originalCreate);
    else Reflect.deleteProperty(URL, 'createObjectURL');
    if (originalRevoke) Object.defineProperty(URL, 'revokeObjectURL', originalRevoke);
    else Reflect.deleteProperty(URL, 'revokeObjectURL');
    TestBed.resetTestingModule();
  });

  it('muestra los botones de copiar publicación y descargar imágenes antes de las acciones existentes', async () => {
    await create();
    const buttons = actionButtons();
    expect(buttons.map((b) => b.title)).toEqual([
      'Copiar publicación',
      'Descargar imágenes',
      'Editar',
      'Eliminar',
    ]);
    expect(buttons[0].getAttribute('aria-label')).toBe('Copiar publicación de Batería LiFePO4');
    expect(buttons[0].querySelector('svg')?.getAttribute('data-p-icon')).toBe('copy');
    expect(buttons[1].getAttribute('aria-label')).toBe('Descargar imágenes de Batería LiFePO4');
    expect(buttons[1].querySelector('svg')?.getAttribute('data-p-icon')).toBe('download');
    expect(buttons[1].disabled).toBe(false);

    const links = el().querySelectorAll('tbody tr:first-child .actions-col a');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('title')).toBe('Ver detalle');
  });

  it('abre el diálogo Anuncio para Revolico con el producto de la fila', async () => {
    await create();

    copyButton().click();

    expect(openMock).toHaveBeenCalledTimes(1);
    expect(openMock).toHaveBeenCalledWith(ProductPublicationDialogComponent, {
      data: { product },
      header: 'Anuncio para Revolico',
      width: '560px',
    });
  });

  it('avisa con un toast si el producto no tiene imágenes', async () => {
    await create([{ ...product, images: [] }]);

    downloadButton().click();
    await flush();

    expect(imageBlobMock).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        toast: true,
        icon: 'error',
        title: 'El producto no tiene imágenes',
      }),
    );
  });

  it('descarga cada imagen como archivo individual con el nombre del SKU', async () => {
    await create();

    downloadButton().click();
    await flush();

    expect(imageBlobMock).toHaveBeenCalledTimes(2);
    expect(imageBlobMock).toHaveBeenNthCalledWith(1, 'p1/a.jpg');
    expect(imageBlobMock).toHaveBeenNthCalledWith(2, 'p1/b.png');
    expect(downloadNames).toEqual(['PRO-0001-1.jpg', 'PRO-0001-2.png']);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ toast: true, icon: 'success', title: '2 imágenes descargadas' }),
    );
  });

  it('usa el singular en el toast cuando descarga una sola imagen', async () => {
    await create([{ ...product, images: ['p1/a.jpg'] }]);

    downloadButton().click();
    await flush();

    expect(downloadNames).toEqual(['PRO-0001-1.jpg']);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ toast: true, icon: 'success', title: 'Imagen descargada' }),
    );
  });

  it('informa si falla alguna imagen y sigue con las demás', async () => {
    await create();
    imageBlobMock
      .mockRejectedValueOnce(new Error('fallo'))
      .mockResolvedValueOnce(new Blob(['img'], { type: 'image/png' }));

    downloadButton().click();
    await flush();

    expect(downloadNames).toEqual(['PRO-0001-2.png']);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        toast: true,
        icon: 'error',
        title: 'Se descargaron 1 de 2 imágenes',
      }),
    );
  });

  it('avisa con un toast si no se pudo descargar ninguna imagen', async () => {
    await create();
    imageBlobMock.mockRejectedValue(new Error('fallo'));

    downloadButton().click();
    await flush();

    expect(downloadNames).toEqual([]);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        toast: true,
        icon: 'error',
        title: 'No se pudieron descargar las imágenes',
      }),
    );
  });

  it('deshabilita el botón mientras descarga y evita descargas simultáneas', async () => {
    await create();
    let resolveBlob!: (blob: Blob) => void;
    const pendingBlob = new Promise<Blob>((resolve) => {
      resolveBlob = resolve;
    });
    imageBlobMock
      .mockReturnValueOnce(pendingBlob)
      .mockResolvedValueOnce(new Blob(['img'], { type: 'image/jpeg' }));

    const first = fixture.componentInstance.downloadImages(product);
    fixture.detectChanges();
    expect(downloadButton().disabled).toBe(true);

    const second = fixture.componentInstance.downloadImages(product);
    resolveBlob(new Blob(['img'], { type: 'image/jpeg' }));
    await Promise.all([first, second]);
    await flush();
    fixture.detectChanges();

    expect(imageBlobMock).toHaveBeenCalledTimes(2);
    expect(downloadNames).toEqual(['PRO-0001-1.jpg', 'PRO-0001-2.png']);
    expect(downloadButton().disabled).toBe(false);
  });

  it('ordena los productos por fecha de creación, el más reciente primero', async () => {
    const oldest = {
      ...product,
      id: 'p-old',
      name: 'Producto viejo',
      createdAt: '2026-01-01T10:00:00.000Z',
    };
    const newest = {
      ...product,
      id: 'p-new',
      name: 'Producto nuevo',
      createdAt: '2026-03-01T10:00:00.000Z',
    };
    const middle = {
      ...product,
      id: 'p-mid',
      name: 'Producto medio',
      createdAt: '2026-02-01T10:00:00.000Z',
    };

    await create([middle, oldest, newest]);

    const names = Array.from(el().querySelectorAll('tbody tr td:nth-child(3) .product-link')).map(
      (link) => link.textContent?.trim(),
    );
    expect(names).toEqual(['Producto nuevo', 'Producto medio', 'Producto viejo']);
  });

  it('muestra el estado como selector con las opciones disponibles', async () => {
    await create();

    const select = statusSelect();
    expect(select).toBeTruthy();
    expect(select.value).toBe('published');
    expect(select.classList.contains('chip')).toBe(true);
    expect(select.classList.contains('status-published')).toBe(true);
    expect(select.title).toBe('Cambiar estado');
    expect(Array.from(select.options).map((o) => [o.value, o.textContent?.trim()])).toEqual([
      ['draft', 'Borrador'],
      ['published', 'Publicado'],
      ['paused', 'Pausado'],
    ]);
    expect(labelText(select)).toBe('Cambiar estado de Batería LiFePO4');
  });

  it('cambia el estado del producto y actualiza la fila y el toast', async () => {
    await create();
    const select = statusSelect();
    select.value = 'paused';
    select.dispatchEvent(new Event('change'));
    await flush();
    fixture.detectChanges();

    expect(updateStatusMock).toHaveBeenCalledWith('p1', 'paused');
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ toast: true, icon: 'success', title: 'Estado actualizado' }),
    );
    expect(statusSelect().value).toBe('paused');
    expect(statusSelect().classList.contains('status-paused')).toBe(true);
    expect(listMock).toHaveBeenCalledTimes(1);
  });

  it('revierte el selector y avisa si falla la actualización de estado', async () => {
    updateStatusMock.mockRejectedValue(new Error('fallo'));
    await create();
    const select = statusSelect();
    select.value = 'draft';
    select.dispatchEvent(new Event('change'));
    await flush();
    fixture.detectChanges();

    expect(updateStatusMock).toHaveBeenCalledWith('p1', 'draft');
    expect(statusSelect().value).toBe('published');
    expect(statusSelect().classList.contains('status-published')).toBe(true);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        toast: true,
        icon: 'error',
        title: 'No se pudo actualizar el estado',
      }),
    );
  });

  const encargo = (over: Partial<FollowUp> = {}): FollowUp => ({
    id: 'f-enc-1',
    customerName: 'María López',
    phone: '+53 5555-1234',
    kind: 'encargo',
    subject: 'Nano',
    status: 'pendiente',
    createdAt: '2026-12-30T10:00:00Z',
    updatedAt: '2026-12-30T10:00:00Z',
    ...over,
  });

  const createProduct = async (): Promise<void> => {
    await create();
    openMock.mockReturnValue({
      onClose: of({
        input: { name: 'Nano Loco AC', price: 10, commissionType: 'percent', commissionValue: 10 },
        newFiles: [],
        removedImagePaths: [],
      }),
    });
    (el().querySelector('.page-header button') as HTMLButtonElement).click();
    await flush();
    await flush();
    fixture.detectChanges();
  };

  it('al crear un producto avisa de los encargos que coinciden y abre Seguimiento filtrado', async () => {
    fireMock.mockResolvedValue({ isConfirmed: true });
    followUpListMock.mockResolvedValue([
      encargo(),
      encargo({ id: 'f-2', kind: 'postventa', customerName: 'Pedro' }),
      encargo({ id: 'f-3', subject: 'Nano', status: 'resuelto' }),
      encargo({ id: 'f-4', subject: 'Batería' }),
    ]);

    await createProduct();

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Hay encargos para este producto',
        confirmButtonText: 'Ir a seguimiento',
        cancelButtonText: 'Cancelar',
        html: expect.stringContaining('María López'),
      }),
    );
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ html: expect.not.stringContaining('Pedro') }),
    );
    expect(navigateSpy).toHaveBeenCalledWith(['/follow-ups'], {
      queryParams: { ids: 'f-enc-1' },
    });
  });

  it('con Cancelar no navega a Seguimiento', async () => {
    fireMock.mockResolvedValue({ isConfirmed: false });
    followUpListMock.mockResolvedValue([encargo()]);

    await createProduct();

    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('no muestra aviso si no hay encargos coincidentes o falla la carga', async () => {
    fireMock.mockResolvedValue({ isConfirmed: true });
    followUpListMock.mockResolvedValue([encargo({ subject: 'Batería' })]);

    await createProduct();

    expect(fireMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Hay encargos para este producto' }),
    );
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('si falla la carga de encargos el producto se crea sin aviso ni error extra', async () => {
    fireMock.mockResolvedValue({ isConfirmed: true });
    followUpListMock.mockRejectedValueOnce(new Error('sin red'));

    await createProduct();

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(fireMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ icon: 'error' }),
    );
  });

  const visibleNames = (): (string | undefined)[] =>
    Array.from(el().querySelectorAll('tbody tr td:nth-child(3) .product-link')).map(
      (link) => link.textContent?.trim(),
    );

  it('el buscador encuentra productos en cualquier estado y sin distinguir acentos', async () => {
    await create([
      { ...product, id: 'p-draft', name: 'Nano Borrador', status: 'draft', createdAt: '2026-03-01T00:00:00Z' },
      { ...product, id: 'p-paused', name: 'Batería Pausada', status: 'paused', createdAt: '2026-02-01T00:00:00Z' },
      { ...product, id: 'p-pub', name: 'Nano Publicado', status: 'published', createdAt: '2026-01-01T00:00:00Z' },
    ]);

    const input = el().querySelector<HTMLInputElement>('#products-search')!;
    input.value = 'nano';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(visibleNames()).toEqual(['Nano Borrador', 'Nano Publicado']);

    input.value = 'bateria';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(visibleNames()).toEqual(['Batería Pausada']);
  });

  it('filtra productos por estado junto al buscador', async () => {
    await create([
      { ...product, id: 'p-draft', name: 'Borrador 1', status: 'draft' },
      { ...product, id: 'p-paused', name: 'Pausado 1', status: 'paused' },
      { ...product, id: 'p-pub', name: 'Publicado 1', status: 'published' },
    ]);

    const select = el().querySelector<HTMLSelectElement>('#products-status')!;
    expect(select).toBeTruthy();
    expect(Array.from(select.options).map((o) => [o.value, o.textContent?.trim()])).toEqual([
      ['all', 'Todos los estados'],
      ['draft', 'Borrador'],
      ['published', 'Publicado'],
      ['paused', 'Pausado'],
    ]);
    expect(visibleNames()).toHaveLength(3);

    select.value = 'draft';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(visibleNames()).toEqual(['Borrador 1']);

    select.value = 'all';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(visibleNames()).toHaveLength(3);
  });

  it('deshabilita el selector mientras guarda y evita cambios simultáneos', async () => {
    await create();
    let resolveUpdate!: () => void;
    const pendingUpdate = new Promise<void>((resolve) => {
      resolveUpdate = resolve;
    });
    updateStatusMock.mockReturnValueOnce(pendingUpdate);

    const select = statusSelect();
    select.value = 'paused';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(select.disabled).toBe(true);
    await fixture.componentInstance.changeStatus(product, {
      target: { value: 'draft' },
    } as unknown as Event);
    expect(updateStatusMock).toHaveBeenCalledTimes(1);
    expect(updateStatusMock).toHaveBeenCalledWith('p1', 'paused');

    resolveUpdate();
    await flush();
    fixture.detectChanges();

    expect(statusSelect().disabled).toBe(false);
    expect(statusSelect().value).toBe('paused');
  });
});
