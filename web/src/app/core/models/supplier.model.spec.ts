import { mapSupplier, toSupplierRow, type SupplierRow } from './supplier.model';

const fullRow: SupplierRow = {
  id: 'uuid-1',
  name: 'Proveedor SA',
  contact_name: 'Ana García',
  phone: '+52 55 1234 5678',
  email: 'ana@prov.com',
  notes: 'Entrega en 5 días',
  created_at: '2025-01-01T00:00:00Z',
  updated_at: '2025-01-02T00:00:00Z',
};

const nullRow: SupplierRow = {
  id: 'uuid-2',
  name: 'Solo nombre',
  contact_name: null,
  phone: null,
  email: null,
  notes: null,
  created_at: '2025-01-01T00:00:00Z',
  updated_at: '2025-01-01T00:00:00Z',
};

describe('mapSupplier', () => {
  it('mapea todos los campos snake_case a camelCase', () => {
    expect(mapSupplier(fullRow)).toEqual({
      id: 'uuid-1',
      name: 'Proveedor SA',
      contactName: 'Ana García',
      phone: '+52 55 1234 5678',
      email: 'ana@prov.com',
      notes: 'Entrega en 5 días',
      createdAt: '2025-01-01T00:00:00Z',
      updatedAt: '2025-01-02T00:00:00Z',
    });
  });

  it('convierte nulls de Postgres a undefined', () => {
    const s = mapSupplier(nullRow);
    expect(s.contactName).toBeUndefined();
    expect(s.phone).toBeUndefined();
    expect(s.email).toBeUndefined();
    expect(s.notes).toBeUndefined();
  });

  it('convierte strings vacíos a undefined', () => {
    const s = mapSupplier({ ...nullRow, phone: '', email: '' });
    expect(s.phone).toBeUndefined();
    expect(s.email).toBeUndefined();
  });
});

describe('toSupplierRow', () => {
  it('convierte input a snake_case con nulls', () => {
    expect(
      toSupplierRow({ name: 'X', contactName: 'Ana', notes: 'n' }),
    ).toEqual({
      name: 'X',
      contact_name: 'Ana',
      phone: null,
      email: null,
      notes: 'n',
    });
  });

  it('roundtrip: mapSupplier(toSupplierRow(input)) conserva campos', () => {
    const input = {
      name: 'Proveedor',
      contactName: 'Luis',
      phone: '123',
      email: 'l@x.com',
      notes: undefined,
    };
    const payload = toSupplierRow(input);
    const row: SupplierRow = {
      id: 'id',
      name: payload.name ?? '',
      contact_name: payload.contact_name ?? null,
      phone: payload.phone ?? null,
      email: payload.email ?? null,
      notes: payload.notes ?? null,
      created_at: 't',
      updated_at: 't',
    };
    const mapped = mapSupplier(row);
    expect(mapped.name).toBe('Proveedor');
    expect(mapped.contactName).toBe('Luis');
    expect(mapped.phone).toBe('123');
    expect(mapped.email).toBe('l@x.com');
    expect(mapped.notes).toBeUndefined();
  });
});
