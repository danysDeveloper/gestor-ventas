import {
  findMatchingEncargos,
  followUpKeywords,
  formatFollowUpDate,
  matchesProductName,
  isValidFollowUpDate,
  isOverdue,
  mapFollowUp,
  matchesFollowUpQuery,
  sortFollowUps,
  toFollowUpRow,
  validateFollowUpInput,
  type FollowUp,
  type FollowUpInput,
  type FollowUpRow,
} from './follow-up';

const aFollowUp = (over: Partial<FollowUp> = {}): FollowUp => ({
  id: 'f1',
  customerName: 'María López',
  phone: '+53 5555-1234',
  kind: 'postventa',
  subject: 'Camiseta talla M',
  note: 'Preguntar si le quedó bien',
  status: 'pendiente',
  nextContactDate: '2027-01-05',
  createdAt: '2026-12-30T10:00:00Z',
  updatedAt: '2026-12-30T10:00:00Z',
  ...over,
});

const aValidInput = (over: Partial<FollowUpInput> = {}): FollowUpInput => ({
  customerName: 'María López',
  phone: '+53 5555-1234',
  kind: 'postventa',
  subject: 'Camiseta talla M',
  note: 'Preguntar si le quedó bien',
  status: 'pendiente',
  nextContactDate: '2027-01-05',
  ...over,
});

describe('core/follow-up — validación y fechas', () => {
  it('input completo válido devuelve lista vacía', () => {
    expect(validateFollowUpInput(aValidInput())).toEqual([]);
    expect(validateFollowUpInput(aValidInput({ nextContactDate: undefined }))).toEqual([]);
  });

  it('nombre vacío o solo espacios', () => {
    expect(validateFollowUpInput(aValidInput({ customerName: '  ' }))).toEqual([
      'El nombre del cliente es obligatorio',
    ]);
  });

  it('tipo o estado inválidos', () => {
    expect(validateFollowUpInput(aValidInput({ kind: 'otro' as never }))).toEqual([
      'El tipo no es válido',
    ]);
    expect(validateFollowUpInput(aValidInput({ status: 'cerrado' as never }))).toEqual([
      'El estado no es válido',
    ]);
  });

  it('fecha de próximo contacto inválida', () => {
    expect(validateFollowUpInput(aValidInput({ nextContactDate: '2026-02-30' }))).toEqual([
      'La fecha de próximo contacto es inválida',
    ]);
  });

  it('isValidFollowUpDate y formatFollowUpDate', () => {
    expect(isValidFollowUpDate('2027-01-05')).toBe(true);
    expect(isValidFollowUpDate('2027-02-30')).toBe(false);
    expect(formatFollowUpDate('2027-01-05')).toBe('05/01/2027');
    expect(formatFollowUpDate(undefined)).toBe('—');
    expect(formatFollowUpDate('no-es-fecha')).toBe('—');
  });
});

describe('core/follow-up — búsqueda y orden', () => {
  const f = aFollowUp();

  it('query vacía coincide y busca en cliente, teléfono, motivo y nota', () => {
    expect(matchesFollowUpQuery(f, '')).toBe(true);
    expect(matchesFollowUpQuery(f, 'maría')).toBe(true);
    expect(matchesFollowUpQuery(f, 'camiseta')).toBe(true);
    expect(matchesFollowUpQuery(f, 'quedó bien')).toBe(true);
    expect(matchesFollowUpQuery(f, '+53 5555-1234')).toBe(true);
    expect(matchesFollowUpQuery(f, '5555')).toBe(true);
    expect(matchesFollowUpQuery(f, 'otra cosa')).toBe(false);
  });

  it('ordena activos primero, luego por próximo contacto y sin fecha al final', () => {
    const list = [
      aFollowUp({ id: 'resuelto', status: 'resuelto' }),
      aFollowUp({ id: 'sin-fecha', status: 'pendiente', nextContactDate: undefined }),
      aFollowUp({ id: 'tarde', status: 'pendiente', nextContactDate: '2027-02-01' }),
      aFollowUp({ id: 'contactado', status: 'contactado', nextContactDate: '2027-01-01' }),
      aFollowUp({ id: 'pronto', status: 'pendiente', nextContactDate: '2027-01-10' }),
    ];
    expect(sortFollowUps(list).map((x) => x.id)).toEqual([
      'pronto',
      'tarde',
      'sin-fecha',
      'contactado',
      'resuelto',
    ]);
  });

  it('isOverdue solo para activos con fecha anterior a hoy', () => {
    const today = '2027-01-05';
    expect(isOverdue(aFollowUp({ nextContactDate: '2027-01-04' }), today)).toBe(true);
    expect(isOverdue(aFollowUp({ nextContactDate: '2027-01-05' }), today)).toBe(false);
    expect(isOverdue(aFollowUp({ nextContactDate: '2027-01-04', status: 'resuelto' }), today)).toBe(
      false,
    );
    expect(isOverdue(aFollowUp({ nextContactDate: undefined }), today)).toBe(false);
  });
});

describe('core/follow-up — mapeos', () => {
  it('mapFollowUp convierte nulos y vacíos', () => {
    const row: FollowUpRow = {
      id: 'f1',
      customer_id: null,
      order_id: '',
      customer_name: 'María',
      phone: null,
      kind: 'encargo',
      subject: '  ',
      note: null,
      status: 'pendiente',
      next_contact_date: null,
      created_at: 'c',
      updated_at: 'u',
      deleted_at: null,
    };
    expect(mapFollowUp(row)).toEqual({
      id: 'f1',
      customerId: undefined,
      orderId: undefined,
      customerName: 'María',
      phone: undefined,
      kind: 'encargo',
      subject: undefined,
      note: undefined,
      status: 'pendiente',
      nextContactDate: undefined,
      createdAt: 'c',
      updatedAt: 'u',
      deletedAt: undefined,
    });
  });

  it('toFollowUpRow recorta y vacía opcionales a null', () => {
    expect(
      toFollowUpRow({
        customerId: 'c1',
        orderId: '',
        customerName: '  María ',
        phone: ' 5555 ',
        kind: 'postventa',
        subject: '',
        note: '  Nota ',
        status: 'contactado',
        nextContactDate: '',
      }),
    ).toEqual({
      customer_id: 'c1',
      order_id: null,
      customer_name: 'María',
      phone: '5555',
      kind: 'postventa',
      subject: null,
      note: 'Nota',
      status: 'contactado',
      next_contact_date: null,
    });
  });
});

describe('core/follow-up — encargos que coinciden con un producto', () => {
  it('normaliza palabras clave: minúsculas, sin acentos y sin signos', () => {
    expect(followUpKeywords('  Batería LiFePO4, 100Ah! ')).toEqual(['bateria', 'lifepo4', '100ah']);
    expect(followUpKeywords(undefined)).toEqual([]);
  });

  it('coincide si el nombre del producto comparte al menos una palabra con el texto buscado', () => {
    expect(matchesProductName('Nano', 'Nano Loco AC')).toBe(true);
    expect(matchesProductName('nano loco', 'NANO-LOCO')).toBe(true);
    expect(matchesProductName('Batería', 'Bateria 100Ah')).toBe(true);
    expect(matchesProductName('Nano Loco AC', 'Nano M5 internacional')).toBe(true);
    expect(matchesProductName('Nano Pro', 'Nano Loco AC')).toBe(true);
    expect(matchesProductName('Nano Loco AC', 'Nano')).toBe(true);
    expect(matchesProductName('Nano Pro', 'Loco AC')).toBe(false);
    expect(matchesProductName('', 'Nano Loco AC')).toBe(false);
    expect(matchesProductName(undefined, 'Nano Loco AC')).toBe(false);
  });

  it('findMatchingEncargos solo devuelve encargos activos (no resueltos)', () => {
    const list = [
      aFollowUp({ id: 'f1', kind: 'encargo', subject: 'Nano', status: 'pendiente' }),
      aFollowUp({ id: 'f2', kind: 'encargo', subject: 'Nano', status: 'contactado' }),
      aFollowUp({ id: 'f3', kind: 'encargo', subject: 'Nano', status: 'resuelto' }),
      aFollowUp({ id: 'f4', kind: 'postventa', subject: 'Nano', status: 'pendiente' }),
      aFollowUp({ id: 'f5', kind: 'encargo', subject: 'Batería', status: 'pendiente' }),
      aFollowUp({ id: 'f6', kind: 'encargo', subject: undefined, status: 'pendiente' }),
    ];
    expect(findMatchingEncargos(list, 'Nano Loco AC').map((f) => f.id)).toEqual(['f1', 'f2']);
    expect(
      findMatchingEncargos(list, 'Nano M5 internacional').map((f) => f.id),
    ).toEqual(['f1', 'f2']);
  });
});
