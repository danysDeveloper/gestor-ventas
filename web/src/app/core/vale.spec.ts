import {
  VALE_FIELDS,
  buildValeTexts,
  buildValesWhatsappUrl,
  buildWhatsappUrl,
  emptyValeValues,
  formatValeMoney,
  normalizeOrderVales,
  normalizeSupplierVales,
  normalizeWhatsappPhone,
  renderValeTemplate,
  type SupplierVale,
  type ValeFieldValues,
} from './vale';

const vales: SupplierVale[] = [
  { title: 'Recogida', template: 'Recoge {{cliente_nombre}} en {{cliente_direccion}}' },
  { title: 'Entrega', template: 'Entrega a {{ cliente_nombre }} por {{total}}' },
  { title: 'Vacío', template: '{{garantia}}' },
];

describe('VALE_FIELDS', () => {
  it('expone los 17 campos del vale', () => {
    expect(VALE_FIELDS).toHaveLength(17);
    expect(VALE_FIELDS.map((f) => f.key)).toContain('precio_proveedor');
    expect(VALE_FIELDS.map((f) => f.key)).toContain('gestor_telefono');
  });

  it('emptyValeValues devuelve todos los campos vacíos', () => {
    const values = emptyValeValues();
    expect(Object.keys(values)).toHaveLength(17);
    expect(Object.values(values).every((v) => v === '')).toBe(true);
  });
});

describe('renderValeTemplate', () => {
  const values: Partial<ValeFieldValues> = {
    cliente_nombre: 'Lisandra Pérez',
    cliente_direccion: 'Calle 19 #3422',
    total: '360 USD',
  };

  it('sustituye variables y admite espacios dentro de las llaves', () => {
    expect(renderValeTemplate(vales[0].template, values)).toBe(
      'Recoge Lisandra Pérez en Calle 19 #3422',
    );
    expect(renderValeTemplate(vales[1].template, values)).toBe(
      'Entrega a Lisandra Pérez por 360 USD',
    );
  });

  it('deja intactas las variables desconocidas y recorta el resultado', () => {
    expect(renderValeTemplate('  Hola {{desconocida}}  ', values)).toBe('Hola {{desconocida}}');
  });

  it('una variable conocida sin valor se sustituye por vacío', () => {
    expect(renderValeTemplate('Garantía: {{garantia}}', { ...values, garantia: '' })).toBe(
      'Garantía:',
    );
  });
});

describe('normalizeSupplierVales', () => {
  it('descarta valores no-array, entradas inválidas y filas incompletas', () => {
    expect(normalizeSupplierVales(null)).toEqual([]);
    expect(normalizeSupplierVales('x')).toEqual([]);
    expect(
      normalizeSupplierVales([
        { title: '  Recogida ', template: ' Hola  ' },
        { title: 'Solo título', template: '   ' },
        { title: '', template: 'Solo texto' },
        null,
        'texto',
        { title: 1, template: 'x' },
      ]),
    ).toEqual([{ title: 'Recogida', template: 'Hola' }]);
  });
});

describe('formatValeMoney', () => {
  it('muestra enteros sin decimales y el resto con dos decimales', () => {
    expect(formatValeMoney(350)).toBe('350 USD');
    expect(formatValeMoney(360)).toBe('360 USD');
    expect(formatValeMoney(10.5)).toBe('10.50 USD');
    expect(formatValeMoney(0.1 + 0.2)).toBe('0.30 USD');
  });
});

describe('normalizeOrderVales', () => {
  it('descarta valores no-array, entradas sin texto y normaliza los campos', () => {
    expect(normalizeOrderVales(null)).toEqual([]);
    expect(normalizeOrderVales('x')).toEqual([]);
    expect(
      normalizeOrderVales([
        { supplierId: ' s1 ', supplierName: ' Prov ', title: ' Recogida ', text: ' Hola ' },
        { title: 'Vacío', text: '   ' },
        { title: 'Sin proveedor', text: 'Texto' },
        null,
        'texto',
        { title: 1, text: 'x' },
      ]),
    ).toEqual([
      { supplierId: 's1', supplierName: 'Prov', title: 'Recogida', text: 'Hola' },
      { title: 'Sin proveedor', text: 'Texto' },
      { title: '', text: 'x' },
    ]);
  });
});

describe('buildValeTexts', () => {
  it('respeta el orden, ignora duplicados e índices fuera de rango', () => {
    const values: Partial<ValeFieldValues> = {
      cliente_nombre: 'Ana',
      cliente_direccion: 'Calle 1',
      garantia: '',
    };
    expect(buildValeTexts(vales, [1, 0, 1, 9], values)).toEqual([
      'Entrega a Ana por {{total}}',
      'Recoge Ana en Calle 1',
    ]);
  });

  it('descarta vales que quedan vacíos', () => {
    const texts = buildValeTexts(vales, [0, 2], {
      cliente_nombre: 'Ana',
      cliente_direccion: 'Calle 1',
      garantia: '  ',
    });
    expect(texts).toEqual(['Recoge Ana en Calle 1']);
  });

  it('sin selección o con plantilla vacía devuelve lista vacía', () => {
    expect(buildValeTexts(vales, [], { cliente_nombre: 'Ana' })).toEqual([]);
    expect(buildValeTexts([], [0], {})).toEqual([]);
  });
});

describe('WhatsApp', () => {
  it('deja el teléfono solo con dígitos', () => {
    expect(normalizeWhatsappPhone('+53 5555-1111')).toBe('5355551111');
    expect(normalizeWhatsappPhone('(5555) 11 11')).toBe('55551111');
    expect(normalizeWhatsappPhone('sin dígitos')).toBe('');
  });

  it('construye la URL wa.me con el texto codificado', () => {
    const url = buildWhatsappUrl('+53 5555-1111', 'Hola & adiós\nTotal: 360 USD');
    expect(url).toBe(
      'https://wa.me/5355551111?text=' + encodeURIComponent('Hola & adiós\nTotal: 360 USD'),
    );
    expect(url).not.toContain('\n');
    expect(url).not.toContain(' ');
  });

  it('devuelve null sin teléfono válido o sin texto', () => {
    expect(buildWhatsappUrl('', 'hola')).toBeNull();
    expect(buildWhatsappUrl('abc', 'hola')).toBeNull();
    expect(buildWhatsappUrl('+53 5555-1111', '   ')).toBeNull();
  });

  it('une varios vales con una línea en blanco y descarta los vacíos', () => {
    const url = buildValesWhatsappUrl('5355551111', ['Vale 1', '  ', 'Vale 2']);
    expect(url).toBe(
      'https://wa.me/5355551111?text=' + encodeURIComponent('Vale 1\n\nVale 2'),
    );
    expect(buildValesWhatsappUrl('5355551111', ['  ', ''])).toBeNull();
    expect(buildValesWhatsappUrl('', ['Vale'])).toBeNull();
  });
});
