import { describe, expect, it } from 'vitest';
import {
  buildProductPublication,
  formatPublicationPrice,
  publicationImageFileName,
} from './product-publication';

describe('formatPublicationPrice', () => {
  it('muestra enteros sin decimales', () => {
    expect(formatPublicationPrice(1450)).toBe('1450');
    expect(formatPublicationPrice(0)).toBe('0');
  });

  it('muestra centavos con 2 decimales', () => {
    expect(formatPublicationPrice(1450.5)).toBe('1450.50');
    expect(formatPublicationPrice(10.99)).toBe('10.99');
  });
});

describe('buildProductPublication', () => {
  it('usa nombre, precio y descripción del producto tal cual', () => {
    expect(
      buildProductPublication({
        name: 'Batería LiFePO4 60V 90AH',
        price: 1450,
        description: 'Disponible.\nGarantía: 1 mes',
      }),
    ).toEqual({
      title: 'Batería LiFePO4 60V 90AH',
      price: '1450',
      description: 'Disponible.\nGarantía: 1 mes',
    });
  });

  it('deja la descripción vacía si el producto no tiene', () => {
    expect(
      buildProductPublication({ name: 'Producto', price: 20.5, description: undefined }),
    ).toEqual({ title: 'Producto', price: '20.50', description: '' });
  });
});

describe('publicationImageFileName', () => {
  it('numera desde 1 y conserva la extensión del path', () => {
    expect(publicationImageFileName('PRO-0002', 'p1/uuid-a.jpg', 0)).toBe('PRO-0002-1.jpg');
    expect(publicationImageFileName('PRO-0002', 'p1/uuid-b.PNG', 1)).toBe('PRO-0002-2.png');
  });

  it('sanea el SKU para que sea un nombre de archivo seguro', () => {
    expect(publicationImageFileName('mi sku/13', 'img.webp', 0)).toBe('mi-sku-13-1.webp');
    expect(publicationImageFileName('  ', 'img.jpg', 0)).toBe('producto-1.jpg');
    expect(publicationImageFileName('../../etc', 'img.jpg', 0)).toBe('etc-1.jpg');
  });

  it('usa jpg si el path no trae una extensión válida', () => {
    expect(publicationImageFileName('SKU-1', 'p1/archivo', 0)).toBe('SKU-1-1.jpg');
    expect(publicationImageFileName('SKU-1', 'p1/archivo.raro!', 0)).toBe('SKU-1-1.jpg');
  });
});
