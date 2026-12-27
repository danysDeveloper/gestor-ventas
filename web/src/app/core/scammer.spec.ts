import {
  formatReportedDate,
  isValidIsoDate,
  isValidPhone,
  mapScammer,
  matchesScammerQuery,
  normalizePhone,
  normalizePhones,
  toScammerRow,
  validateScammerInput,
  type Scammer,
  type ScammerInput,
  type ScammerRow,
} from './scammer';

const aScammer = (over: Partial<Scammer> = {}): Scammer => ({
  id: 's1',
  name: 'Juan Pérez',
  phones: ['+53 5555-1234'],
  phonesNormalized: ['55551234'],
  address: 'Calle 1 #2, Vedado',
  details: 'No pagó la mercancía',
  reportedBy: 'Proveedor Uno',
  reportedAt: '2026-12-26',
  createdAt: '2026-12-26T10:00:00.000Z',
  updatedAt: '2026-12-26T10:00:00.000Z',
  ...over,
});

const aValidInput = (over: Partial<ScammerInput> = {}): ScammerInput => ({
  name: 'Juan Pérez',
  phones: ['+53 5555-1234', '5555 1234'],
  address: 'Calle 1 #2, Vedado',
  details: 'No pagó la mercancía',
  reportedBy: 'Proveedor Uno',
  reportedAt: '2026-12-26',
  ...over,
});

describe('core/scammer — normalizePhone', () => {
  it('normaliza prefijo +53, espacios, guiones, paréntesis y puntos', () => {
    expect(normalizePhone('+53 5555-1234')).toBe('55551234');
    expect(normalizePhone('53 5555 1234')).toBe('55551234');
    expect(normalizePhone('+5355551234')).toBe('55551234');
    expect(normalizePhone('5555-1234')).toBe('55551234');
    expect(normalizePhone('(5555) 12.34')).toBe('55551234');
    expect(normalizePhone('  +53 5555 1234  ')).toBe('55551234');
  });

  it('solo quita 53 cuando es 53 + 8 dígitos y deja otros caracteres intactos', () => {
    expect(normalizePhone('531234567890')).toBe('531234567890');
    expect(normalizePhone('abc')).toBe('abc');
  });

  it('es idempotente', () => {
    for (const raw of ['+53 5555-1234', '53 5555 1234']) {
      expect(normalizePhone(normalizePhone(raw))).toBe(normalizePhone(raw));
    }
  });
});

describe('core/scammer — validación de teléfonos y fechas', () => {
  it('isValidPhone exige de 6 a 15 dígitos', () => {
    expect(isValidPhone('abc')).toBe(false);
    expect(isValidPhone('12345')).toBe(false);
    expect(isValidPhone('123456')).toBe(true);
    expect(isValidPhone('55551234')).toBe(true);
  });

  it('normalizePhones normaliza, descarta vacíos y deduplica preservando orden', () => {
    expect(normalizePhones(['+53 5555-1234', '55551234', '   ', '5555 1234'])).toEqual([
      '55551234',
    ]);
    expect(normalizePhones(['5555 1234', '6666 4321', '55551234'])).toEqual([
      '55551234',
      '66664321',
    ]);
  });

  it('formatReportedDate formatea YYYY-MM-DD o devuelve —', () => {
    expect(formatReportedDate('2026-12-26')).toBe('26/12/2026');
    expect(formatReportedDate('')).toBe('—');
    expect(formatReportedDate('no-es-fecha')).toBe('—');
  });

  it('isValidIsoDate valida fechas reales', () => {
    expect(isValidIsoDate('2026-12-26')).toBe(true);
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('')).toBe(false);
    expect(isValidIsoDate('2026-2-3')).toBe(false);
  });
});

describe('core/scammer — validateScammerInput', () => {
  it('input completo válido devuelve lista vacía', () => {
    expect(validateScammerInput(aValidInput())).toEqual([]);
  });

  it('nombre vacío o solo espacios', () => {
    expect(validateScammerInput(aValidInput({ name: '' }))).toEqual(['El nombre es obligatorio']);
    expect(validateScammerInput(aValidInput({ name: '   ' }))).toEqual(['El nombre es obligatorio']);
  });

  it('sin teléfonos no vacíos tras normalizar', () => {
    expect(validateScammerInput(aValidInput({ phones: [] }))).toEqual([
      'Agrega al menos un teléfono',
    ]);
    expect(validateScammerInput(aValidInput({ phones: ['', '   '] }))).toEqual([
      'Agrega al menos un teléfono',
    ]);
  });

  it('teléfono inválido se reporta una sola vez', () => {
    expect(validateScammerInput(aValidInput({ phones: ['12'] }))).toEqual([
      'Teléfono inválido: usa entre 6 y 15 dígitos',
    ]);
    expect(validateScammerInput(aValidInput({ phones: ['12', 'abc'] }))).toEqual([
      'Teléfono inválido: usa entre 6 y 15 dígitos',
    ]);
  });

  it('fecha del reporte inválida', () => {
    expect(validateScammerInput(aValidInput({ reportedAt: '2026-02-30' }))).toEqual([
      'La fecha del reporte es inválida',
    ]);
  });
});

describe('core/scammer — matchesScammerQuery', () => {
  const s = aScammer();

  it('query vacía o solo espacios coincide', () => {
    expect(matchesScammerQuery(s, '')).toBe(true);
    expect(matchesScammerQuery(s, '   ')).toBe(true);
  });

  it('coincide por nombre sin distinguir mayúsculas, dirección, detalles o reportado por', () => {
    expect(matchesScammerQuery(s, 'juan')).toBe(true);
    expect(matchesScammerQuery(s, 'PÉREZ')).toBe(true);
    expect(matchesScammerQuery(s, 'vedado')).toBe(true);
    expect(matchesScammerQuery(s, 'mercancía')).toBe(true);
    expect(matchesScammerQuery(s, 'proveedor')).toBe(true);
  });

  it('coincide por teléfono normalizado (con +53 o prefijo)', () => {
    expect(matchesScammerQuery(s, '+53 5555-1234')).toBe(true);
    expect(matchesScammerQuery(s, '5555')).toBe(true);
  });

  it('no coincide con otro texto ni con otro teléfono', () => {
    expect(matchesScammerQuery(s, 'otra cosa')).toBe(false);
    expect(matchesScammerQuery(s, '66664321')).toBe(false);
  });
});

describe('core/scammer — mapScammer y toScammerRow', () => {
  it('mapScammer convierte columnas nulas y opcionales vacías', () => {
    const row: ScammerRow = {
      id: 's1',
      name: 'Juan Pérez',
      phones: null,
      phones_normalized: null,
      address: null,
      details: '',
      reported_by: '   ',
      reported_at: '2026-12-26',
      created_at: '2026-12-26T10:00:00.000Z',
      updated_at: '2026-12-26T10:00:00.000Z',
      deleted_at: null,
    };
    expect(mapScammer(row)).toEqual({
      id: 's1',
      name: 'Juan Pérez',
      phones: [],
      phonesNormalized: [],
      address: undefined,
      details: undefined,
      reportedBy: undefined,
      reportedAt: '2026-12-26',
      createdAt: '2026-12-26T10:00:00.000Z',
      updatedAt: '2026-12-26T10:00:00.000Z',
      deletedAt: undefined,
    });
  });

  it('mapScammer conserva datos completos y deleted_at', () => {
    const row: ScammerRow = {
      id: 's1',
      name: 'Juan Pérez',
      phones: ['+53 5555-1234'],
      phones_normalized: ['55551234'],
      address: 'Calle 1',
      details: 'Detalle',
      reported_by: 'Proveedor',
      reported_at: '2026-12-26',
      created_at: 'c',
      updated_at: 'u',
      deleted_at: '2026-12-27T00:00:00.000Z',
    };
    expect(mapScammer(row)).toEqual({
      id: 's1',
      name: 'Juan Pérez',
      phones: ['+53 5555-1234'],
      phonesNormalized: ['55551234'],
      address: 'Calle 1',
      details: 'Detalle',
      reportedBy: 'Proveedor',
      reportedAt: '2026-12-26',
      createdAt: 'c',
      updatedAt: 'u',
      deletedAt: '2026-12-27T00:00:00.000Z',
    });
  });

  it('toScammerRow recorta, calcula phones_normalized y vacía opcionales a null', () => {
    const row = toScammerRow({
      name: '  Juan Pérez  ',
      phones: [' +53 5555-1234 ', '  ', '5555 1234', '6666 4321'],
      address: '  Calle 1  ',
      details: '   ',
      reportedBy: '',
      reportedAt: '2026-12-26',
    });
    expect(row).toEqual({
      name: 'Juan Pérez',
      phones: ['+53 5555-1234', '5555 1234', '6666 4321'],
      phones_normalized: ['55551234', '66664321'],
      address: 'Calle 1',
      details: null,
      reported_by: null,
      reported_at: '2026-12-26',
    });
  });
});
