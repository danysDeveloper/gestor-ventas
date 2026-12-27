import { mapCustomer, toCustomerRow, type CustomerRow } from './customer.model';

const fullRow: CustomerRow = {
  id: 'uuid-1',
  name: 'María López',
  phone: '+52 55 9876 5432',
  email: 'maria@mail.com',
  address: 'Av. Reforma 123, CDMX',
  notes: 'Prefiere WhatsApp',
  is_mipyme: true,
  has_import_permit: true,
  import_permit_number: 'MIP-001',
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
  is_mipyme: null,
  has_import_permit: null,
  import_permit_number: null,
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
      isMipyme: true,
      hasImportPermit: true,
      importPermitNumber: 'MIP-001',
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
    expect(c.importPermitNumber).toBeUndefined();
  });

  it('devuelve booleanos false por defecto si faltan los campos MIPYME/permiso', () => {
    const c = mapCustomer(nullRow);
    expect(c.isMipyme).toBe(false);
    expect(c.hasImportPermit).toBe(false);

    const legacy = mapCustomer({
      ...nullRow,
      is_mipyme: undefined,
      has_import_permit: undefined,
    });
    expect(legacy.isMipyme).toBe(false);
    expect(legacy.hasImportPermit).toBe(false);
  });

  it('convierte strings vacíos a undefined', () => {
    const c = mapCustomer({ ...nullRow, phone: '', email: '', import_permit_number: '' });
    expect(c.phone).toBeUndefined();
    expect(c.email).toBeUndefined();
    expect(c.importPermitNumber).toBeUndefined();
  });
});

describe('toCustomerRow', () => {
  it('convierte input a snake_case con nulls y defaults MIPYME', () => {
    expect(toCustomerRow({ name: 'X', address: 'Calle 1' })).toEqual({
      name: 'X',
      phone: null,
      email: null,
      address: 'Calle 1',
      notes: null,
      is_mipyme: false,
      has_import_permit: false,
      import_permit_number: null,
    });
  });

  it('incluye is_mipyme, has_import_permit e import_permit_number', () => {
    expect(
      toCustomerRow({
        name: 'MIPYME SA',
        isMipyme: true,
        hasImportPermit: true,
        importPermitNumber: 'MIP-001',
      }),
    ).toMatchObject({
      is_mipyme: true,
      has_import_permit: true,
      import_permit_number: 'MIP-001',
    });
  });

  it('guarda vacío el nº de permiso si el permiso no está marcado', () => {
    expect(
      toCustomerRow({
        name: 'Sin permiso',
        isMipyme: true,
        hasImportPermit: false,
        importPermitNumber: 'MIP-999',
      }),
    ).toMatchObject({ has_import_permit: false, import_permit_number: null });
  });

  it('roundtrip: mapCustomer(toCustomerRow(input)) conserva campos', () => {
    const input = {
      name: 'Cliente',
      phone: '123',
      email: 'c@x.com',
      address: 'Dir',
      notes: undefined,
      isMipyme: true,
      hasImportPermit: true,
      importPermitNumber: 'P-1',
    };
    const payload = toCustomerRow(input);
    const row: CustomerRow = {
      id: 'id',
      name: payload.name ?? '',
      phone: payload.phone ?? null,
      email: payload.email ?? null,
      address: payload.address ?? null,
      notes: payload.notes ?? null,
      is_mipyme: payload.is_mipyme ?? null,
      has_import_permit: payload.has_import_permit ?? null,
      import_permit_number: payload.import_permit_number ?? null,
      created_at: 't',
      updated_at: 't',
    };
    const mapped = mapCustomer(row);
    expect(mapped.name).toBe('Cliente');
    expect(mapped.phone).toBe('123');
    expect(mapped.email).toBe('c@x.com');
    expect(mapped.address).toBe('Dir');
    expect(mapped.notes).toBeUndefined();
    expect(mapped.isMipyme).toBe(true);
    expect(mapped.hasImportPermit).toBe(true);
    expect(mapped.importPermitNumber).toBe('P-1');
  });
});
