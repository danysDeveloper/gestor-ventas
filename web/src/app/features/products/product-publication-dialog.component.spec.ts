import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '../../core/models/product.model';
import { MODAL_DATA } from '../../shared/ui/modal';
import { ProductPublicationDialogComponent } from './product-publication-dialog.component';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
const originalExecCommand = Object.getOwnPropertyDescriptor(document, 'execCommand');

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const product: Product = {
  id: 'p1',
  sku: 'PRO-0002',
  name: 'Batería LiFePO4 60V 90AH',
  description: 'Disponible.\nGarantía: 1 mes',
  images: ['p1/a.jpg'],
  price: 1450,
  commissionType: 'percent',
  commissionValue: 10,
  status: 'published',
  channelIds: [],
  createdAt: 't',
  updatedAt: 't',
};

describe('ProductPublicationDialogComponent', () => {
  let fixture: ComponentFixture<ProductPublicationDialogComponent>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  const create = async (over: Partial<Product> = {}): Promise<HTMLElement> => {
    await TestBed.configureTestingModule({
      imports: [ProductPublicationDialogComponent],
      providers: [{ provide: MODAL_DATA, useValue: { product: { ...product, ...over } } }],
    }).compileComponents();
    fixture = TestBed.createComponent(ProductPublicationDialogComponent);
    fixture.detectChanges();
    return el();
  };

  const setClipboard = (writeText: ReturnType<typeof vi.fn>): void => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
      writable: true,
    });
  };

  const buttons = (): HTMLButtonElement[] => Array.from(el().querySelectorAll('button'));

  beforeEach(() => {
    fireMock.mockReset();
    Object.defineProperty(document, 'execCommand', {
      value: vi.fn(() => false),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
    if (originalExecCommand) Object.defineProperty(document, 'execCommand', originalExecCommand);
    else Reflect.deleteProperty(document, 'execCommand');
    TestBed.resetTestingModule();
  });

  it('muestra la introducción, los campos de solo lectura y los botones pedidos', async () => {
    const root = await create();

    expect(root.querySelector('.publication-intro')?.textContent?.trim()).toBe(
      'Copia cada campo y selecciona USD en Revolico. La publicación es manual.',
    );

    const labels = Array.from(root.querySelectorAll('label')).map((l) => l.textContent?.trim());
    expect(labels).toEqual(['Título', 'Precio (USD)', 'Descripción']);

    const title = root.querySelector('#publication-title') as HTMLTextAreaElement;
    const price = root.querySelector('#publication-price') as HTMLInputElement;
    const description = root.querySelector('#publication-description') as HTMLTextAreaElement;
    expect(title.value).toBe(product.name);
    expect(price.value).toBe('1450');
    expect(description.value).toBe(product.description);
    expect(title.readOnly).toBe(true);
    expect(price.readOnly).toBe(true);
    expect(description.readOnly).toBe(true);

    const btns = buttons();
    expect(btns.map((b) => b.textContent?.trim())).toEqual([
      'Copiar título',
      'Copiar precio (usd)',
      'Copiar descripción',
    ]);
    for (const b of btns) {
      expect(b.type).toBe('button');
      expect(b.classList.contains('btn-primary')).toBe(true);
      expect(b.classList.contains('btn-block')).toBe(true);
    }
  });

  it('formatea precios con centavos y deshabilita Copiar descripción si está vacía', async () => {
    const root = await create({ price: 1450.5, description: undefined });
    expect((root.querySelector('#publication-price') as HTMLInputElement).value).toBe('1450.50');
    const description = root.querySelector('#publication-description') as HTMLTextAreaElement;
    expect(description.value).toBe('');

    const writeText = vi.fn();
    setClipboard(writeText);
    const copyDescription = buttons()[2];
    expect(copyDescription.disabled).toBe(true);
    copyDescription.click();
    await flush();
    expect(writeText).not.toHaveBeenCalled();
    expect(fireMock).not.toHaveBeenCalled();
  });

  it('copia el título y muestra el toast de éxito', async () => {
    await create();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);

    buttons()[0].click();
    await flush();

    expect(writeText).toHaveBeenCalledWith(product.name);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ toast: true, icon: 'success', title: 'Título copiado' }),
    );
  });

  it('copia el precio formateado y muestra el toast de éxito', async () => {
    await create();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);

    buttons()[1].click();
    await flush();

    expect(writeText).toHaveBeenCalledWith('1450');
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ toast: true, icon: 'success', title: 'Precio copiado' }),
    );
  });

  it('copia la descripción y muestra el toast de éxito', async () => {
    await create();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);

    buttons()[2].click();
    await flush();

    expect(writeText).toHaveBeenCalledWith(product.description);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({ toast: true, icon: 'success', title: 'Descripción copiada' }),
    );
  });

  it('muestra un toast de error si no se pudo copiar', async () => {
    await create();
    setClipboard(vi.fn().mockRejectedValue(new Error('denegado')));

    buttons()[0].click();
    await flush();

    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        toast: true,
        icon: 'error',
        title: 'No se pudo copiar al portapapeles',
      }),
    );
  });
});
