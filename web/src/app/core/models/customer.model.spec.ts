import { mapCustomer, toCustomerRow, type CustomerRow } from './customer.model';

const fullRow: CustomerRow = {
  id: 'uuid-1',
  name: 'María López',
  phone: '+52 55 9876 5432',
  email: 'maria@mail.com',
  address: 'Av. Reforma 123, CDMX',
  notes: 'Prefiere WhatsApp',
  created_at: '2025-01-01T00:00:00Z',
  updated_at: '2025-01-02T00:00:00Z',
};

const nullRow: CustomerRow = {
  id: 'uuid-2',
  name: 'Cliente mínimo',
  phone: null,
  email: null,
  address: null,
  notes: null,
  created_at: '2025-01-01T00:00:00Z',
  updated_at: '2025-01-01T00:00:00Z',
};

describe('mapCustomer', () => {
  it('mapea todos los campos snake_case a camelCase', () => {
    expect(mapCustomer(fullRow)).toEqual({
      id: 'uuid-1',
      name: 'María López',
      phone: '+52 55 9876 5432',
      email: 'maria@mail.com',
      address: 'Av. Reforma 123, CDMX',
      notes: 'Prefiere WhatsApp',
      createdAt: '2025-01-01T00:00:00Z',
      updatedAt: '2025-01-02T00:00:00Z',
    });
  });

  it('convierte nulls de Postgres a undefined', () => {
    const c = mapCustomer(nullRow);
    expect(c.phone).toBeUndefined();
    expect(c.email).toBeUndefined();
    expect(c.address).toBeUndefined();
    expect(c.notes).toBeUndefined();
  });

  it('convierte strings vacíos a undefined', () => {
    const c = mapCustomer({ ...nullRow, phone: '', email: '' });
    expect(c.phone).toBeUndefined();
    expect(c.email).toBeUndefined();
  });
});

describe('toCustomerRow', () => {
  it('convierte input a snake_case con nulls', () => {
    expect(toCustomerRow({ name: 'X', address: 'Calle 1' })).toEqual({
      name: 'X',
      phone: null,
      email: null,
      address: 'Calle 1',
      notes: null,
    });
  });

  it('roundtrip: mapCustomer(toCustomerRow(input)) conserva campos', () => {
    const input = {
      name: 'Cliente',
      phone: '123',
      email: 'c@x.com',
      address: 'Dir',
      notes: undefined,
    };
    const payload = toCustomerRow(input);
    const row: CustomerRow = {
      id: 'id',
      name: payload.name ?? '',
      phone: payload.phone ?? null,
      email: payload.email ?? null,
      address: payload.address ?? null,
      notes: payload.notes ?? null,
      created_at: 't',
      updated_at: 't',
    };
    const mapped = mapCustomer(row);
    expect(mapped.name).toBe('Cliente');
    expect(mapped.phone).toBe('123');
    expect(mapped.email).toBe('c@x.com');
    expect(mapped.address).toBe('Dir');
    expect(mapped.notes).toBeUndefined();
  });
});
