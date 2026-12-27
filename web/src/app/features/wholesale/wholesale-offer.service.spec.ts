import { vi } from 'vitest';
import { WholesaleOfferService } from './wholesale-offer.service';
import { supabase } from '../../core/supabase.client';
import {
  toPriceTierRows,
  toCommissionTierRows,
  toWholesaleOfferRow,
} from '../../core/models/wholesale.model';
import type {
  WholesaleOfferInput,
  WholesaleOfferRow,
  WholesalePriceTierRow,
  WholesaleCommissionTierRow,
} from '../../core/models/wholesale.model';

/**
 * Mock del módulo supabase.client: `from(table)` devuelve un query builder
 * encadenable que registra cada llamada y resuelve con la siguiente
 * respuesta encolada para esa tabla (`{ data, error }`).
 */
interface Call {
  table: string;
  method: string;
  args: unknown[];
}

const mocks = vi.hoisted(() => {
  const state = {
    queues: new Map<string, { data: unknown; error: unknown }[]>(),
    calls: [] as Call[],
  };

  const next = (table: string) => {
    const queue = state.queues.get(table) ?? [];
    return queue.length > 0 ? queue.shift()! : { data: null, error: null };
  };

  function createBuilder(table: string) {
    const rec =
      (method: string) =>
      (...args: unknown[]) => {
        state.calls.push({ table, method, args });
        return builder;
      };
    const terminal = (method: string) => {
      state.calls.push({ table, method, args: [] });
      return Promise.resolve(next(table));
    };
    const builder: Record<string, unknown> = {
      select: rec('select'),
      insert: rec('insert'),
      update: rec('update'),
      delete: rec('delete'),
      eq: rec('eq'),
      order: rec('order'),
      is: rec('is'),
      in: rec('in'),
      single: () => terminal('single'),
      maybeSingle: () => terminal('maybeSingle'),
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve(next(table)).then(resolve, reject),
    };
    return builder;
  }

  return { state, createBuilder };
});

const { state } = mocks;

const enqueue = (table: string, data: unknown, error: unknown = null) => {
  const queue = state.queues.get(table) ?? [];
  queue.push({ data, error });
  state.queues.set(table, queue);
};

const callsFor = (table: string, method: string) =>
  state.calls.filter((c) => c.table === table && c.method === method);

// ─── Fixtures ──────────────────────────────────────────────────────────

const orderRow = (over: Partial<WholesaleOfferRow> = {}): WholesaleOfferRow => ({
  id: 'off-1',
  supplier_id: 'sup-1',
  kind: 'normal',
  name: 'Pepsi 500ml',
  description: null,
  images: [],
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
  created_at: '2026-12-26T00:00:00Z',
  updated_at: '2026-12-26T00:00:00Z',
  deleted_at: null,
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

// fixed_min_purchase: escalones de precio y de comisión contiguos;
// el último escalón de cada uno no tiene máximo.
const fixedMinInput = (): WholesaleOfferInput => ({
  supplierId: 'sup-1',
  kind: 'normal',
  name: 'Coca',
  status: 'active',
  packageUnit: 'cajas',
  unitsPerPackage: 24,
  baseUnit: 'unidades',
  priceTiers: [
    { minQuantity: 30, maxQuantity: 100, priceUsd: 0.5, priceCup: 125 },
    { minQuantity: 101, priceUsd: 0.5, priceCup: 125 },
  ],
  commissionType: 'fixed_min_purchase',
  commissionCurrency: 'CUP',
  commissionTiers: [
    { minQuantity: 30, maxQuantity: 99, blockSize: 50, amount: 5000 },
    { minQuantity: 100, blockSize: 200, amount: 20000 },
  ],
});

const priceTierRow = (over: Partial<WholesalePriceTierRow> = {}): WholesalePriceTierRow => ({
  id: 'pt-1',
  offer_id: 'off-1',
  min_quantity: 50,
  max_quantity: 100,
  price_usd: '0.80',
  price_cup: '200.00',
  created_at: '2026-12-26T00:00:00Z',
  ...over,
});

const commissionTierRow = (over: Partial<WholesaleCommissionTierRow> = {}): WholesaleCommissionTierRow => ({
  id: 'ct-1',
  offer_id: 'off-1',
  min_quantity: 30,
  max_quantity: 99,
  block_size: 50,
  amount: '5000.00',
  created_at: '2026-12-26T00:00:00Z',
  ...over,
});

// ─── Tests ──────────────────────────────────────────────────────────────

describe('WholesaleOfferService', () => {
  let service: WholesaleOfferService;
  let storageMock: {
    upload: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    createSignedUrls: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    state.queues.clear();
    state.calls.length = 0;
    vi.spyOn(supabase, 'from').mockImplementation(
      (table: string) => mocks.createBuilder(table) as never,
    );
    storageMock = {
      upload: vi.fn(() => Promise.resolve({ data: { path: 'x' }, error: null })),
      remove: vi.fn(() => Promise.resolve({ data: null, error: null })),
      createSignedUrls: vi.fn(() =>
        Promise.resolve({ data: [{ signedUrl: 'https://signed/x' }], error: null }),
      ),
    };
    Object.defineProperty(supabase, 'storage', {
      value: { from: vi.fn(() => storageMock) },
      configurable: true,
    });
    service = new WholesaleOfferService();
  });

  afterEach(() => vi.restoreAllMocks());

  describe('create', () => {
    it('inserta la oferta + escalones de precio', async () => {
      enqueue('wholesale_offers', orderRow(), null); // single()
      enqueue('wholesale_price_tiers', [], null);
      enqueue('wholesale_commission_tiers', [], null);

      const result = await service.create(normalInput());

      expect(result.id).toBe('off-1');
      expect(callsFor('wholesale_offers', 'insert')[0].args[0]).toEqual(
        toWholesaleOfferRow(normalInput()),
      );
      const tierInsert = callsFor('wholesale_price_tiers', 'insert')[0].args[0] as unknown[];
      expect(tierInsert).toEqual(toPriceTierRows('off-1', normalInput().priceTiers ?? []));
      expect(result.priceTiers).toHaveLength(2);
    });

    it('inserta también escalones de comisión para fixed_min_purchase', async () => {
      enqueue('wholesale_offers', orderRow(), null);
      enqueue('wholesale_price_tiers', [], null);
      enqueue('wholesale_commission_tiers', [], null);

      const input = fixedMinInput();
      await service.create(input);

      const commInsert = callsFor('wholesale_commission_tiers', 'insert')[0].args[0] as unknown[];
      expect(commInsert).toEqual(toCommissionTierRows('off-1', input.commissionTiers ?? []));
    });

    it('con input inválido lanza el mensaje y no llama a Supabase', async () => {
      const bad: WholesaleOfferInput = {
        ...normalInput(),
        priceTiers: [
          { minQuantity: 50, maxQuantity: 100, priceUsd: 0.8 },
          { minQuantity: 102, priceUsd: 0.75 },
        ],
      };
      await expect(service.create(bad)).rejects.toThrow('contiguos');
      expect(callsFor('wholesale_offers', 'insert')).toHaveLength(0);
    });
  });

  describe('update', () => {
    it('rechaza cambiar el tipo de una oferta', async () => {
      enqueue('wholesale_offers', orderRow(), null); // get → maybeSingle
      await expect(
        service.update('off-1', { ...fixedMinInput(), kind: 'import' }),
      ).rejects.toThrow('No se puede cambiar el tipo de una oferta');
      expect(callsFor('wholesale_offers', 'insert')).toHaveLength(0);
    });
  });

  describe('list', () => {
    it('agrupa escalones y toma supplierName del embed', async () => {
      enqueue('wholesale_offers', [{ ...orderRow(), supplier: { name: 'Pepsi Cuba' } }], null);
      enqueue('wholesale_price_tiers', [priceTierRow()], null);
      enqueue('wholesale_commission_tiers', [], null);

      const offers = await service.list();

      expect(offers).toHaveLength(1);
      expect(offers[0].supplierName).toBe('Pepsi Cuba');
      expect(offers[0].priceTiers).toHaveLength(1);
    });
  });

  describe('uploadImages', () => {
    it('lanza antes de subir si un archivo no es imagen', async () => {
      await expect(
        service.uploadImages('off-1', [{ name: 'a.txt', type: 'text/plain' } as File]),
      ).rejects.toThrow('no es un archivo de imagen');
    });

    it('>6 imágenes lanza el error de capacidad', async () => {
      enqueue('wholesale_offers', orderRow({ images: [] }), null); // currentImages → single()
      const files = Array.from({ length: 7 }, (_, i) => new File(['x'], `f${i}.png`, { type: 'image/png' }));
      await expect(service.uploadImages('off-1', files)).rejects.toThrow(
        'Máximo 6 imágenes por producto',
      );
    });

    it('sube los archivos a wholesale/{offerId}/{uuid}.{ext} y actualiza images', async () => {
      enqueue('wholesale_offers', orderRow({ images: ['wholesale/off-1/old.png'] }), null);
      enqueue('wholesale_offers', orderRow({ images: ['wholesale/off-1/old.png'] }), null); // segunda lectura en uploadImages
      const files = [new File(['x'], 'a.png', { type: 'image/png' })];
      const paths = await service.uploadImages('off-1', files);
      expect(paths).toHaveLength(1);
      expect(paths[0]).toMatch(/^wholesale\/off-1\/[0-9a-f-]{36}\.png$/);
      expect(storageMock.upload).toHaveBeenCalledTimes(1);
      const update = callsFor('wholesale_offers', 'update')[0];
      expect(update.args[0]).toEqual({
        images: ['wholesale/off-1/old.png', paths[0]],
      });
    });
  });

  describe('removeImages', () => {
    it('actualiza images y llama storage.remove', async () => {
      enqueue(
        'wholesale_offers',
        orderRow({ images: ['wholesale/off-1/a.png', 'wholesale/off-1/b.png'] }),
        null,
      );
      await service.removeImages('off-1', ['wholesale/off-1/a.png']);
      const update = callsFor('wholesale_offers', 'update')[0];
      expect(update.args[0]).toEqual({ images: ['wholesale/off-1/b.png'] });
      expect(storageMock.remove).toHaveBeenCalledWith(['wholesale/off-1/a.png']);
    });
  });
});
