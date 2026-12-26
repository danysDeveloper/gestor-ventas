import {
  commissionLabel,
  mapProduct,
  toProductRow,
  validateCommission,
  validateImageFiles,
  MAX_PRODUCT_IMAGES,
  type ProductRow,
} from './product.model';

const fullRow: ProductRow = {
  id: 'uuid-1',
  sku: 'SKU-001',
  name: 'Producto A',
  description: 'Descripción',
  images: ['p1/img1.png', 'p1/img2.jpg'],
  price: 199.99,
  supplier_id: 'sup-1',
  supplier_cost: 80.5,
  commission_type: 'percent',
  commission_value: 15,
  stock: 10,
  status: 'published',
  created_at: '2025-01-01T00:00:00Z',
  updated_at: '2025-01-02T00:00:00Z',
};

describe('mapProduct', () => {
  it('mapea snake_case a camelCase', () => {
    const p = mapProduct(fullRow, ['ch-1', 'ch-2']);
    expect(p).toEqual({
      id: 'uuid-1',
      sku: 'SKU-001',
      name: 'Producto A',
      description: 'Descripción',
      images: ['p1/img1.png', 'p1/img2.jpg'],
      price: 199.99,
      supplierId: 'sup-1',
      supplierCost: 80.5,
      commissionType: 'percent',
      commissionValue: 15,
      stock: 10,
      status: 'published',
      channelIds: ['ch-1', 'ch-2'],
      createdAt: '2025-01-01T00:00:00Z',
      updatedAt: '2025-01-02T00:00:00Z',
    });
  });

  it('convierte nulls y numeric strings de Postgres', () => {
    const p = mapProduct({
      ...fullRow,
      description: null,
      supplier_id: null,
      supplier_cost: null,
      stock: null,
      images: null,
      price: '10.50',
      commission_value: '7.25',
    });
    expect(p.description).toBeUndefined();
    expect(p.supplierId).toBeUndefined();
    expect(p.supplierCost).toBeUndefined();
    expect(p.stock).toBeUndefined();
    expect(p.images).toEqual([]);
    expect(p.price).toBe(10.5);
    expect(p.commissionValue).toBe(7.25);
  });
});

describe('toProductRow', () => {
  it('convierte input a snake_case con nulls y omite sku (lo genera la base de datos)', () => {
    const row = toProductRow({
      name: 'P',
      price: 10,
      commissionType: 'fixed',
      commissionValue: 5,
      status: 'draft',
      channelIds: [],
    });
    expect(row).toEqual({
      name: 'P',
      description: null,
      price: 10,
      supplier_id: null,
      supplier_cost: null,
      commission_type: 'fixed',
      commission_value: 5,
      stock: null,
      status: 'draft',
    });
    expect('sku' in row).toBe(false);
  });
});

describe('commissionLabel', () => {
  it('percent → "15%"', () => {
    expect(commissionLabel({ commissionType: 'percent', commissionValue: 15 })).toBe('15%');
  });

  it('percent con decimales → "7.5%"', () => {
    expect(commissionLabel({ commissionType: 'percent', commissionValue: 7.5 })).toBe('7.5%');
  });

  it('fixed → "$5"', () => {
    expect(commissionLabel({ commissionType: 'fixed', commissionValue: 5 })).toBe('$5');
  });

  it('fixed con decimales → "$5.50"', () => {
    expect(commissionLabel({ commissionType: 'fixed', commissionValue: 5.5 })).toBe('$5.5');
  });
});

describe('validateCommission', () => {
  it('rechaza comisión negativa', () => {
    expect(validateCommission('percent', -1)).toBe('La comisión no puede ser negativa');
    expect(validateCommission('fixed', -0.01)).toBe('La comisión no puede ser negativa');
  });

  it('acepta cero y valores positivos', () => {
    expect(validateCommission('percent', 0)).toBeNull();
    expect(validateCommission('percent', 100)).toBeNull();
    expect(validateCommission('fixed', 12.5)).toBeNull();
  });

  it('rechaza percent mayor a 100', () => {
    expect(validateCommission('percent', 101)).toBe('El porcentaje no puede superar 100%');
  });
});

describe('validateImageFiles', () => {
  const img = (name: string) => ({ name, type: 'image/png' });
  const txt = { name: 'notas.txt', type: 'text/plain' };

  it('rechaza más de 6 imágenes en total', () => {
    const files = Array.from({ length: MAX_PRODUCT_IMAGES + 1 }, (_, i) => img(`f${i}.png`));
    expect(validateImageFiles(files)).toBe('Máximo 6 imágenes por producto');
    expect(validateImageFiles(files.slice(1), 5)).toBe('Máximo 6 imágenes por producto');
    // borde exacto: 2 nuevas + 4 existentes = 6 → válido
    expect(validateImageFiles(files.slice(5), 4)).toBeNull();
  });

  it('rechaza archivos que no son imagen', () => {
    expect(validateImageFiles([img('a.png'), txt])).toBe('Solo se permiten archivos de imagen');
    expect(validateImageFiles([txt])).toBe('Solo se permiten archivos de imagen');
  });

  it('acepta selección válida', () => {
    expect(validateImageFiles([img('a.png'), img('b.jpg')], 4)).toBeNull();
    expect(validateImageFiles([])).toBeNull();
  });
});
