import { describe, expect, it } from 'vitest';
import {
  canTransitionReservation,
  computeImportReservation,
  computeWholesaleLine,
  findCommissionTier,
  findPriceTier,
  formatIsoDate,
  isCustomerImportEligible,
  validateOfferInput,
} from './wholesale';
import {
  mapCommissionTier,
  mapImportReservation,
  mapPriceTier,
  mapWholesaleOffer,
  mapWholesaleOrder,
  mapWholesaleOrderItem,
  toCommissionTierRows,
  toPriceTierRows,
  toWholesaleOfferRow,
  type CommissionTier,
  type ImportReservationRow,
  type PriceTier,
  type WholesaleOffer,
  type WholesaleOfferInput,
  type WholesaleOfferRow,
  type WholesaleOrderItemRow,
  type WholesaleOrderRow,
} from './models/wholesale.model';

/**
 * Oferta normal base (S2): Pepsi, caja de 24, escalones 50–100 → 0.80 USD /
 * 200 CUP por unidad; 101+ → 0.75 USD / 190 CUP; comisión 5%.
 */
const offer = (over: Partial<WholesaleOffer> = {}): WholesaleOffer => ({
  id: 'off-1',
  supplierId: 'sup-1',
  kind: 'normal',
  name: 'Pepsi 500ml',
  images: [],
  status: 'active',
  packageUnit: 'cajas',
  unitsPerPackage: 24,
  baseUnit: 'unidades',
  priceTiers: [
    { id: 'pt1', offerId: 'off-1', minQuantity: 50, maxQuantity: 100, priceUsd: 0.8, priceCup: 200 },
    { id: 'pt2', offerId: 'off-1', minQuantity: 101, priceUsd: 0.75, priceCup: 190 },
  ],
  commissionTiers: [],
  commissionType: 'percent',
  commissionPercent: 5,
  createdAt: '2026-12-26T00:00:00Z',
  updatedAt: '2026-12-26T00:00:00Z',
  ...over,
});

const normalInput = (over: Partial<WholesaleOfferInput> = {}): WholesaleOfferInput => ({
  supplierId: 'sup-1',
  kind: 'normal',
  name: 'Pepsi 500ml',
  status: 'active',
  packageUnit: 'cajas',
  unitsPerPackage: 24,
  baseUnit: 'unidades',
  priceTiers: [
    { minQuantity: 50, maxQuantity: 100, priceUsd: 0.8, priceCup: 200 },
    { minQuantity: 101, priceUsd: 0.75, priceCup: 190 },
  ],
  commissionType: 'percent',
  commissionPercent: 5,
  ...over,
});

const importInput = (over: Partial<WholesaleOfferInput> = {}): WholesaleOfferInput => ({
  supplierId: 'sup-2',
  kind: 'import',
  name: 'Contenedor de aceite',
  status: 'active',
  containerPriceUsd: 50000,
  containerPriceCup: 1200000,
  commissionType: 'fixed_per_container',
  commissionFixedAmount: 500,
  commissionCurrency: 'USD',
  ...over,
});

describe('validateOfferInput', () => {
  it('valida una oferta normal completa', () => {
    expect(validateOfferInput(normalInput())).toEqual([]);
  });

  it('valida una oferta de importación completa', () => {
    expect(validateOfferInput(importInput())).toEqual([]);
  });

  it('exige proveedor y nombre', () => {
    const errors = validateOfferInput(normalInput({ supplierId: '', name: '   ' }));
    expect(errors).toContain('El proveedor es obligatorio');
    expect(errors).toContain('El nombre es obligatorio');
  });

  it('rechaza huecos entre escalones de precio', () => {
    const errors = validateOfferInput(
      normalInput({
        priceTiers: [
          { minQuantity: 50, maxQuantity: 100, priceUsd: 0.8 },
          { minQuantity: 102, priceUsd: 0.75 },
        ],
      }),
    );
    expect(errors).toContain('Los escalones de precio deben estar en orden y ser contiguos');
  });

  it('el último escalón de precio no debe tener cantidad máxima', () => {
    const errors = validateOfferInput(
      normalInput({
        priceTiers: [{ minQuantity: 50, maxQuantity: 100, priceUsd: 0.8 }],
      }),
    );
    expect(errors).toContain('El último escalón de precio no debe tener cantidad máxima');
  });

  it('cada escalón de precio necesita precio en USD o CUP', () => {
    const errors = validateOfferInput(
      normalInput({
        priceTiers: [
          { minQuantity: 50, maxQuantity: 100, priceUsd: 0.8 },
          { minQuantity: 101 },
        ],
      }),
    );
    expect(errors).toContain('Cada escalón de precio necesita precio en USD o CUP');
  });

  it('exige al menos un escalón de precio', () => {
    const errors = validateOfferInput(normalInput({ priceTiers: [] }));
    expect(errors).toContain('La oferta necesita al menos un escalón de precio');
  });

  it('exige empaque, unidad base y unidades por empaque', () => {
    const errors = validateOfferInput(
      normalInput({ packageUnit: ' ', baseUnit: '', unitsPerPackage: 0 }),
    );
    expect(errors).toContain('El empaque es obligatorio');
    expect(errors).toContain('La unidad base es obligatoria');
    expect(errors).toContain('Las unidades por empaque deben ser al menos 1');
  });

  it('rechaza porcentajes fuera de 0–100', () => {
    expect(validateOfferInput(normalInput({ commissionPercent: 101 }))).toContain(
      'El porcentaje de comisión debe estar entre 0 y 100',
    );
    expect(validateOfferInput(normalInput({ commissionPercent: -1 }))).toContain(
      'El porcentaje de comisión debe estar entre 0 y 100',
    );
  });

  it('per_unit exige base, monto y moneda', () => {
    const errors = validateOfferInput(
      normalInput({
        commissionType: 'per_unit',
        commissionPercent: undefined,
        commissionFixedAmount: 500,
        commissionUnitBasis: undefined,
        commissionCurrency: undefined,
      }),
    );
    expect(errors).toContain('La comisión por unidad necesita una base (artículo o empaque)');
    expect(errors).toContain('La comisión necesita una moneda (USD o CUP)');
  });

  it('fixed_min_purchase sin escalones da error', () => {
    const errors = validateOfferInput(
      normalInput({
        commissionType: 'fixed_min_purchase',
        commissionPercent: undefined,
        commissionCurrency: 'CUP',
        commissionTiers: [],
      }),
    );
    expect(errors).toContain('La oferta necesita al menos un escalón de comisión');
  });

  it('el primer escalón de comisión debe empezar en la compra mínima', () => {
    const errors = validateOfferInput(
      normalInput({
        commissionType: 'fixed_min_purchase',
        commissionPercent: undefined,
        commissionCurrency: 'CUP',
        commissionTiers: [
          { minQuantity: 60, maxQuantity: 100, blockSize: 50, amount: 5000 },
          { minQuantity: 101, blockSize: 200, amount: 20000 },
        ],
      }),
    );
    expect(errors).toContain('El primer escalón de comisión debe empezar en 50');
  });

  it('una oferta normal no usa comisión por contenedor', () => {
    const errors = validateOfferInput(
      normalInput({
        commissionType: 'fixed_per_container',
        commissionPercent: undefined,
        commissionFixedAmount: 500,
        commissionCurrency: 'USD',
      }),
    );
    expect(errors).toContain('Una oferta normal no usa comisión por contenedor');
  });

  it('una oferta de importación usa comisión fija por contenedor', () => {
    const errors = validateOfferInput(
      importInput({ commissionType: 'percent', commissionPercent: 5 }),
    );
    expect(errors).toContain('Una oferta de importación usa comisión fija por contenedor');
  });

  it('una oferta de importación necesita precio por contenedor', () => {
    const errors = validateOfferInput(
      importInput({ containerPriceUsd: undefined, containerPriceCup: undefined }),
    );
    expect(errors).toContain(
      'La oferta de importación necesita precio por contenedor en USD o CUP',
    );
  });
});

describe('findPriceTier / findCommissionTier', () => {
  const tiers: PriceTier[] = offer().priceTiers;

  it('aplica el escalón correcto con máximo inclusivo', () => {
    expect(findPriceTier(tiers, 50)?.id).toBe('pt1');
    expect(findPriceTier(tiers, 100)?.id).toBe('pt1');
    expect(findPriceTier(tiers, 101)?.id).toBe('pt2');
    expect(findPriceTier(tiers, 49)).toBeUndefined();
  });

  it('encuentra el escalón de comisión por cantidad de empaques', () => {
    const commissionTiers: CommissionTier[] = [
      { id: 'ct1', offerId: 'off-1', minQuantity: 50, maxQuantity: 199, blockSize: 50, amount: 5000 },
      { id: 'ct2', offerId: 'off-1', minQuantity: 200, blockSize: 200, amount: 20000 },
    ];
    expect(findCommissionTier(commissionTiers, 199)?.id).toBe('ct1');
    expect(findCommissionTier(commissionTiers, 200)?.id).toBe('ct2');
    expect(findCommissionTier(commissionTiers, 49)).toBeUndefined();
  });
});

describe('computeWholesaleLine', () => {
  it('50 cajas USD: precio 0.80, 1200 unidades, subtotal 960.00, comisión 48.00 USD', () => {
    expect(computeWholesaleLine(offer(), 50, 'USD')).toEqual({
      unitBasePrice: 0.8,
      unitsTotal: 1200,
      subtotal: 960,
      commissionAmount: 48,
      commissionCurrency: 'USD',
    });
  });

  it('100 cajas USD sigue en el primer escalón: subtotal 1,920.00, comisión 96.00', () => {
    const calc = computeWholesaleLine(offer(), 100, 'USD');
    expect(calc.unitBasePrice).toBe(0.8);
    expect(calc.subtotal).toBe(1920);
    expect(calc.commissionAmount).toBe(96);
  });

  it('101 cajas USD pasa al segundo escalón: precio 0.75, 2424 unidades, comisión 90.90', () => {
    const calc = computeWholesaleLine(offer(), 101, 'USD');
    expect(calc.unitBasePrice).toBe(0.75);
    expect(calc.unitsTotal).toBe(2424);
    expect(calc.subtotal).toBe(1818);
    expect(calc.commissionAmount).toBe(90.9);
  });

  it('50 cajas CUP: subtotal 240,000.00 y comisión 12,000.00 en CUP', () => {
    const calc = computeWholesaleLine(offer(), 50, 'CUP');
    expect(calc.unitBasePrice).toBe(200);
    expect(calc.subtotal).toBe(240000);
    expect(calc.commissionAmount).toBe(12000);
    expect(calc.commissionCurrency).toBe('CUP');
  });

  it('49 cajas lanza el error de mínimo de compra', () => {
    expect(() => computeWholesaleLine(offer(), 49, 'USD')).toThrow(
      'La cantidad mínima de compra es 50 cajas',
    );
  });

  it('moneda sin precio en el escalón lanza error claro', () => {
    const onlyUsd = offer({
      priceTiers: [
        { id: 'pt1', offerId: 'off-1', minQuantity: 50, maxQuantity: 100, priceUsd: 0.8 },
      ],
    });
    expect(() => computeWholesaleLine(onlyUsd, 50, 'CUP')).toThrow(
      'La oferta no tiene precio en CUP',
    );
    expect(() => computeWholesaleLine(offer(), 50, 'USD')).not.toThrow();
  });

  it('per_unit base artículo: 500 CUP × 720 unidades = 360,000.00 CUP aunque la venta sea USD', () => {
    const perArticle = offer({
      priceTiers: [{ id: 'pt1', offerId: 'off-1', minQuantity: 30, priceUsd: 0.8, priceCup: 200 }],
      commissionType: 'per_unit',
      commissionPercent: undefined,
      commissionUnitBasis: 'article',
      commissionFixedAmount: 500,
      commissionCurrency: 'CUP',
    });
    const calc = computeWholesaleLine(perArticle, 30, 'USD');
    expect(calc.subtotal).toBe(576); // 720 × 0.80
    expect(calc.commissionAmount).toBe(360000);
    expect(calc.commissionCurrency).toBe('CUP');
  });

  it('per_unit base empaque: 500 CUP × 30 cajas = 15,000.00 CUP', () => {
    const perPackage = offer({
      priceTiers: [{ id: 'pt1', offerId: 'off-1', minQuantity: 30, priceUsd: 0.8, priceCup: 200 }],
      commissionType: 'per_unit',
      commissionPercent: undefined,
      commissionUnitBasis: 'package',
      commissionFixedAmount: 500,
      commissionCurrency: 'CUP',
    });
    const calc = computeWholesaleLine(perPackage, 30, 'USD');
    expect(calc.commissionAmount).toBe(15000);
    expect(calc.commissionCurrency).toBe('CUP');
  });

  it('fixed_min_purchase cobra por bloques completos con su moneda propia', () => {
    const fixedMin = offer({
      commissionType: 'fixed_min_purchase',
      commissionPercent: undefined,
      commissionCurrency: 'CUP',
      commissionTiers: [
        { id: 'ct1', offerId: 'off-1', minQuantity: 50, maxQuantity: 199, blockSize: 50, amount: 5000 },
        { id: 'ct2', offerId: 'off-1', minQuantity: 200, blockSize: 200, amount: 20000 },
      ],
    });
    const cases: [number, number][] = [
      [50, 5000],
      [100, 10000],
      [150, 15000],
      [199, 15000],
      [200, 20000],
      [250, 20000],
      [400, 40000],
      [450, 40000],
    ];
    for (const [qty, expectedCommission] of cases) {
      const calc = computeWholesaleLine(fixedMin, qty, 'USD');
      expect(calc.commissionAmount).toBe(expectedCommission);
      expect(calc.commissionCurrency).toBe('CUP');
    }
  });

  it('rechaza ofertas que no son normales', () => {
    const imported = offer({ kind: 'import' as const, priceTiers: [] });
    expect(() => computeWholesaleLine(imported, 50, 'USD')).toThrow('no es de tipo normal');
  });
});

describe('formatIsoDate', () => {
  it("formatea 'YYYY-MM-DD' como 'DD/MM/YYYY'", () => {
    expect(formatIsoDate('2026-12-26')).toBe('26/12/2026');
  });

  it('devuelve — para vacío o inválido', () => {
    expect(formatIsoDate(null)).toBe('—');
    expect(formatIsoDate(undefined)).toBe('—');
    expect(formatIsoDate('')).toBe('—');
    expect(formatIsoDate('no-es-fecha')).toBe('—');
    expect(formatIsoDate('2026-02-30')).toBe('—');
  });
});

describe('mapeos de ofertas', () => {
  const row: WholesaleOfferRow = {
    id: 'off-1',
    supplier_id: 'sup-1',
    kind: 'normal',
    name: 'Pepsi 500ml',
    description: 'Refresco',
    images: ['wholesale/off-1/a.jpg'],
    notes: null,
    status: 'active',
    package_unit: 'cajas',
    units_per_package: 24,
    base_unit: 'unidades',
    container_price_usd: null,
    container_price_cup: null,
    commission_type: 'percent',
    commission_percent: '5.00',
    commission_unit_basis: null,
    commission_fixed_amount: null,
    commission_currency: null,
    created_at: '2026-12-26T00:00:00Z',
    updated_at: '2026-12-26T00:00:00Z',
    deleted_at: null,
    supplier: { name: 'Pepsi Cuba' },
  };

  it('mapWholesaleOffer mapea la fila con escalones y nombre del proveedor', () => {
    const mapped = mapWholesaleOffer(
      row,
      [
        {
          id: 'pt1',
          offer_id: 'off-1',
          min_quantity: 50,
          max_quantity: 100,
          price_usd: '0.80',
          price_cup: '200.00',
          created_at: '2026-12-26T00:00:00Z',
        },
      ],
      [],
    );
    expect(mapped).toMatchObject({
      id: 'off-1',
      supplierId: 'sup-1',
      supplierName: 'Pepsi Cuba',
      kind: 'normal',
      name: 'Pepsi 500ml',
      description: 'Refresco',
      images: ['wholesale/off-1/a.jpg'],
      status: 'active',
      packageUnit: 'cajas',
      unitsPerPackage: 24,
      baseUnit: 'unidades',
      commissionType: 'percent',
      commissionPercent: 5,
    });
    expect(mapped.priceTiers).toEqual([
      {
        id: 'pt1',
        offerId: 'off-1',
        minQuantity: 50,
        maxQuantity: 100,
        priceUsd: 0.8,
        priceCup: 200,
      },
    ]);
    expect(mapped.commissionTiers).toEqual([]);
    expect(mapped.deletedAt).toBeUndefined();
  });

  it('mapWholesaleOffer normaliza nulos y embeds como array', () => {
    const mapped = mapWholesaleOffer({
      ...row,
      description: null,
      images: null,
      supplier: [{ name: 'Otro' }],
      deleted_at: '2026-12-26T10:00:00Z',
    });
    expect(mapped.description).toBeUndefined();
    expect(mapped.images).toEqual([]);
    expect(mapped.supplierName).toBe('Otro');
    expect(mapped.deletedAt).toBe('2026-12-26T10:00:00Z');
  });

  it('mapPriceTier/mapCommissionTier convierten números y null→undefined', () => {
    expect(
      mapPriceTier({
        id: 'pt1',
        offer_id: 'off-1',
        min_quantity: 50,
        max_quantity: null,
        price_usd: '0.80',
        price_cup: null,
        created_at: '2026-12-26T00:00:00Z',
      }),
    ).toEqual({
      id: 'pt1',
      offerId: 'off-1',
      minQuantity: 50,
      maxQuantity: undefined,
      priceUsd: 0.8,
      priceCup: undefined,
    });
    expect(
      mapCommissionTier({
        id: 'ct1',
        offer_id: 'off-1',
        min_quantity: 50,
        max_quantity: 199,
        block_size: 50,
        amount: '5000.00',
        created_at: '2026-12-26T00:00:00Z',
      }),
    ).toEqual({
      id: 'ct1',
      offerId: 'off-1',
      minQuantity: 50,
      maxQuantity: 199,
      blockSize: 50,
      amount: 5000,
    });
  });

  it('toWholesaleOfferRow produce el payload snake_case sin tocar images', () => {
    const payload = toWholesaleOfferRow(normalInput());
    expect(payload).toMatchObject({
      supplier_id: 'sup-1',
      kind: 'normal',
      name: 'Pepsi 500ml',
      description: null,
      notes: null,
      status: 'active',
      package_unit: 'cajas',
      units_per_package: 24,
      base_unit: 'unidades',
      container_price_usd: null,
      container_price_cup: null,
      commission_type: 'percent',
      commission_percent: 5,
      commission_unit_basis: null,
      commission_fixed_amount: null,
      commission_currency: null,
    });
    expect(Object.keys(payload)).not.toContain('images');
    expect(Object.keys(payload)).not.toContain('id');

    const importPayload = toWholesaleOfferRow(importInput());
    expect(importPayload).toMatchObject({
      kind: 'import',
      package_unit: null,
      units_per_package: null,
      base_unit: null,
      container_price_usd: 50000,
      commission_type: 'fixed_per_container',
      commission_fixed_amount: 500,
      commission_currency: 'USD',
    });
  });

  it('toPriceTierRows/toCommissionTierRows añaden offer_id y null en máximos', () => {
    expect(
      toPriceTierRows('off-1', [
        { minQuantity: 50, maxQuantity: 100, priceUsd: 0.8 },
        { minQuantity: 101, priceCup: 190 },
      ]),
    ).toEqual([
      { offer_id: 'off-1', min_quantity: 50, max_quantity: 100, price_usd: 0.8, price_cup: null },
      { offer_id: 'off-1', min_quantity: 101, max_quantity: null, price_usd: null, price_cup: 190 },
    ]);
    expect(
      toCommissionTierRows('off-1', [{ minQuantity: 50, maxQuantity: 199, blockSize: 50, amount: 5000 }]),
    ).toEqual([
      { offer_id: 'off-1', min_quantity: 50, max_quantity: 199, block_size: 50, amount: 5000 },
    ]);
  });
});

/** Oferta de importación (S4): 50,000 USD / 1,200,000 CUP por contenedor. */
const importOffer = (over: Partial<WholesaleOffer> = {}): WholesaleOffer =>
  offer({
    kind: 'import',
    packageUnit: undefined,
    unitsPerPackage: undefined,
    baseUnit: undefined,
    priceTiers: [],
    commissionTiers: [],
    containerPriceUsd: 50000,
    containerPriceCup: 1200000,
    commissionType: 'fixed_per_container',
    commissionPercent: undefined,
    commissionFixedAmount: 500,
    commissionCurrency: 'USD',
    ...over,
  });

describe('computeImportReservation', () => {
  it('50,000 USD × 2 contenedores: total 100,000, reserva 10%, saldo 90%, comisión 1,000 USD', () => {
    expect(computeImportReservation(importOffer(), 2, 'USD')).toEqual({
      unitPrice: 50000,
      total: 100000,
      reserveAmount: 10000,
      balanceAmount: 90000,
      commissionAmount: 1000,
      commissionCurrency: 'USD',
    });
  });

  it('redondeo con centavos: 33.33 × 3 = 99.99 → reserva 10.00 + saldo 89.99 exacto', () => {
    const calc = computeImportReservation(importOffer({ containerPriceUsd: 33.33 }), 3, 'USD');
    expect(calc.total).toBe(99.99);
    expect(calc.reserveAmount).toBe(10);
    expect(calc.balanceAmount).toBe(89.99);
    expect(calc.reserveAmount + calc.balanceAmount).toBe(calc.total);
  });

  it('usa el precio de la moneda pedida y su comisión', () => {
    const calc = computeImportReservation(importOffer(), 2, 'CUP');
    expect(calc.unitPrice).toBe(1200000);
    expect(calc.total).toBe(2400000);
    expect(calc.commissionCurrency).toBe('USD');
  });

  it('moneda sin precio por contenedor lanza error claro', () => {
    expect(() =>
      computeImportReservation(importOffer({ containerPriceCup: undefined }), 1, 'CUP'),
    ).toThrow('La oferta no tiene precio en CUP');
  });

  it('rechaza contenedores inválidos y ofertas que no son de importación', () => {
    expect(() => computeImportReservation(importOffer(), 0, 'USD')).toThrow(
      'al menos 1 contenedor',
    );
    expect(() => computeImportReservation(importOffer(), -2, 'USD')).toThrow(
      'al menos 1 contenedor',
    );
    expect(() => computeImportReservation(importOffer(), 1.5, 'USD')).toThrow(
      'al menos 1 contenedor',
    );
    expect(() => computeImportReservation(offer(), 1, 'USD')).toThrow('no es de importación');
  });
});

describe('canTransitionReservation', () => {
  it('reserved permite in_transit y cancelled', () => {
    expect(canTransitionReservation('reserved', 'in_transit')).toBe(true);
    expect(canTransitionReservation('reserved', 'cancelled')).toBe(true);
  });

  it('in_transit solo permite arrived (no cancelar)', () => {
    expect(canTransitionReservation('in_transit', 'cancelled')).toBe(false);
    expect(canTransitionReservation('in_transit', 'arrived')).toBe(true);
  });

  it('arrived → delivered y terminales sin salidas', () => {
    expect(canTransitionReservation('arrived', 'delivered')).toBe(true);
    expect(canTransitionReservation('delivered', 'reserved')).toBe(false);
    expect(canTransitionReservation('cancelled', 'in_transit')).toBe(false);
  });
});

describe('isCustomerImportEligible', () => {
  it('solo es elegible un cliente MIPYME con permiso de importación', () => {
    expect(isCustomerImportEligible({ isMipyme: true, hasImportPermit: true })).toBe(true);
    expect(isCustomerImportEligible({ isMipyme: true, hasImportPermit: false })).toBe(false);
    expect(isCustomerImportEligible({ isMipyme: false, hasImportPermit: true })).toBe(false);
    expect(isCustomerImportEligible({ isMipyme: false, hasImportPermit: false })).toBe(false);
  });
});

describe('mapeos de ventas mayoristas y reservas', () => {
  it('mapWholesaleOrder mapea snake_case, teléfono y moneda', () => {
    const row: WholesaleOrderRow = {
      id: 'wo-1',
      customer_id: 'cust-1',
      customer_name: 'MIPYME La Estrella',
      customer_phone: '  ',
      channel_id: null,
      currency: 'CUP',
      status: 'pending',
      notes: null,
      subtotal: '240000.00',
      total: '240000.00',
      created_at: '2026-12-26T00:00:00Z',
      updated_at: '2026-12-26T00:00:00Z',
    };
    expect(mapWholesaleOrder(row)).toEqual({
      id: 'wo-1',
      customerId: 'cust-1',
      customerName: 'MIPYME La Estrella',
      customerPhone: undefined,
      channelId: undefined,
      currency: 'CUP',
      status: 'pending',
      notes: undefined,
      subtotal: 240000,
      total: 240000,
      createdAt: '2026-12-26T00:00:00Z',
      updatedAt: '2026-12-26T00:00:00Z',
    });
  });

  it('mapWholesaleOrderItem conserva el snapshot del ítem', () => {
    const row: WholesaleOrderItemRow = {
      id: 'woi-1',
      wholesale_order_id: 'wo-1',
      offer_id: 'off-1',
      offer_name: 'Pepsi 500ml',
      supplier_id: 'sup-1',
      supplier_name: 'Pepsi Cuba',
      package_unit: 'cajas',
      units_per_package: 24,
      base_unit: 'unidades',
      quantity_packages: 50,
      unit_base_price: '0.80',
      subtotal: '960.00',
      commission_amount: '12000.00',
      commission_currency: 'CUP',
      created_at: '2026-12-26T00:00:00Z',
    };
    expect(mapWholesaleOrderItem(row)).toEqual({
      id: 'woi-1',
      wholesaleOrderId: 'wo-1',
      offerId: 'off-1',
      offerName: 'Pepsi 500ml',
      supplierId: 'sup-1',
      supplierName: 'Pepsi Cuba',
      packageUnit: 'cajas',
      unitsPerPackage: 24,
      baseUnit: 'unidades',
      quantityPackages: 50,
      unitBasePrice: 0.8,
      subtotal: 960,
      commissionAmount: 12000,
      commissionCurrency: 'CUP',
      createdAt: '2026-12-26T00:00:00Z',
    });
  });

  it('mapImportReservation mapea montos, moneda y fechas de pago', () => {
    const row: ImportReservationRow = {
      id: 'res-1',
      customer_id: 'cust-9',
      customer_name: 'Importadora del Sur',
      offer_id: 'off-2',
      offer_name: 'Contenedor de aceite',
      status: 'in_transit',
      currency: 'USD',
      containers: 2,
      unit_price: '50000.00',
      total: '100000.00',
      reserve_amount: '10000.00',
      balance_amount: '90000.00',
      reserve_paid_at: '2026-12-20',
      balance_paid_at: null,
      created_at: '2026-12-26T00:00:00Z',
      updated_at: '2026-12-26T00:00:00Z',
    };
    expect(mapImportReservation(row)).toEqual({
      id: 'res-1',
      customerId: 'cust-9',
      customerName: 'Importadora del Sur',
      offerId: 'off-2',
      offerName: 'Contenedor de aceite',
      status: 'in_transit',
      currency: 'USD',
      containers: 2,
      unitPrice: 50000,
      total: 100000,
      reserveAmount: 10000,
      balanceAmount: 90000,
      reservePaidAt: '2026-12-20',
      balancePaidAt: undefined,
      createdAt: '2026-12-26T00:00:00Z',
      updatedAt: '2026-12-26T00:00:00Z',
    });
  });
});
