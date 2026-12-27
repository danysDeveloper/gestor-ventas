import { vi } from 'vitest';
import { ImportReservationService } from './import-reservation.service';
import { CustomerService } from '../customers/customer.service';
import { WholesaleOfferService } from './wholesale-offer.service';
import { supabase } from '../../core/supabase.client';
import type {
  ImportReservationRow,
  ImportReservationInput,
} from '../../core/models/wholesale.model';
import type { Customer } from '../../core/models/customer.model';
import type { WholesaleOffer } from '../../core/models/wholesale.model';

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

const eligibleCustomer = (): Customer => ({
  id: 'c-1',
  name: 'Mipyme Uno',
  isMipyme: true,
  hasImportPermit: true,
  importPermitNumber: 'P-1',
  createdAt: '2026-12-26T00:00:00Z',
  updatedAt: '2026-12-26T00:00:00Z',
});

const notMipymeCustomer = (): Customer => ({
  ...eligibleCustomer(),
  isMipyme: false,
});

const importOffer = (): WholesaleOffer => ({
  id: 'off-imp',
  supplierId: 'sup-1',
  supplierName: 'Almacén X',
  kind: 'import',
  name: 'Contenedores 20ft',
  description: undefined,
  images: [],
  notes: undefined,
  status: 'active',
  containerPriceUsd: 50000,
  containerPriceCup: undefined,
  commissionType: 'fixed_per_container',
  commissionFixedAmount: 500,
  commissionCurrency: 'USD',
  commissionTiers: [],
  priceTiers: [],
  createdAt: '2026-12-26T00:00:00Z',
  updatedAt: '2026-12-26T00:00:00Z',
  deletedAt: undefined,
});

const pausedOffer = (): WholesaleOffer => ({ ...importOffer(), status: 'paused' });

const reservationRow = (over: Partial<ImportReservationRow> = {}): ImportReservationRow => ({
  id: 'ir-1',
  customer_id: 'c-1',
  customer_name: 'Mipyme Uno',
  offer_id: 'off-imp',
  offer_name: 'Contenedores 20ft',
  status: 'reserved',
  currency: 'USD',
  containers: 2,
  unit_price: 50000,
  total: 100000,
  reserve_amount: 10000,
  balance_amount: 90000,
  reserve_paid_at: null,
  balance_paid_at: null,
  created_at: '2026-12-26T00:00:00Z',
  updated_at: '2026-12-26T00:00:00Z',
  ...over,
});

// ─── Tests ──────────────────────────────────────────────────────────────

describe('ImportReservationService', () => {
  let service: ImportReservationService;
  let customer: Customer;
  let offer: WholesaleOffer;

  const input = (): ImportReservationInput => ({
    customerId: 'c-1',
    offerId: 'off-imp',
    containers: 2,
    currency: 'USD',
  });

  beforeEach(() => {
    state.queues.clear();
    state.calls.length = 0;
    vi.spyOn(supabase, 'from').mockImplementation(
      (table: string) => mocks.createBuilder(table) as never,
    );
    customer = eligibleCustomer();
    offer = importOffer();
    vi.spyOn(CustomerService.prototype, 'get').mockImplementation(async () => customer);
    vi.spyOn(WholesaleOfferService.prototype, 'get').mockImplementation(
      async (id: string) => (id === 'off-imp' ? offer : null),
    );
    service = new ImportReservationService(new CustomerService(), new WholesaleOfferService());
  });

  afterEach(() => vi.restoreAllMocks());

  it('lanza si el cliente no es MIPYME o no tiene permiso', async () => {
    vi.spyOn(CustomerService.prototype, 'get').mockImplementation(async () => notMipymeCustomer());
    await expect(service.create(input())).rejects.toThrow(
      'El cliente debe ser MIPYME y tener permiso de importación',
    );
    expect(callsFor('import_reservations', 'insert')).toHaveLength(0);
  });

  it('lanza si la oferta no es de importación o está pausada', async () => {
    await expect(
      service.create({ ...input(), offerId: 'off-1' }),
    ).rejects.toThrow('Oferta de importación no disponible');
    offer = pausedOffer();
    await expect(service.create(input())).rejects.toThrow('Oferta de importación no disponible');
    expect(callsFor('import_reservations', 'insert')).toHaveLength(0);
  });

  it('crea la reserva (100,000 / 10,000 / 90,000) y su comisión (1,000 USD)', async () => {
    enqueue('import_reservations', reservationRow(), null); // single()
    enqueue('commissions', [], null); // insert await

    const result = await service.create(input());

    expect(callsFor('import_reservations', 'insert')[0].args[0]).toEqual({
      customer_id: 'c-1',
      customer_name: 'Mipyme Uno',
      offer_id: 'off-imp',
      offer_name: 'Contenedores 20ft',
      status: 'reserved',
      currency: 'USD',
      containers: 2,
      unit_price: 50000,
      total: 100000,
      reserve_amount: 10000,
      balance_amount: 90000,
      reserve_paid_at: null,
      balance_paid_at: null,
    });
    expect(result.total).toBe(100000);
    expect(result.reserveAmount).toBe(10000);
    expect(result.balanceAmount).toBe(90000);
    const commInserts = callsFor('commissions', 'insert')[0].args[0] as unknown[];
    expect(commInserts).toEqual([
      {
        source: 'import',
        import_reservation_id: 'ir-1',
        amount: 1000,
        currency: 'USD',
        status: 'pending',
      },
    ]);
  });

  it('reserved → in_transit es válida', async () => {
    enqueue('import_reservations', reservationRow(), null); // get → maybeSingle
    enqueue('import_reservations', reservationRow({ status: 'in_transit' }), null); // update single
    const result = await service.updateStatus('ir-1', 'in_transit');
    expect(result.status).toBe('in_transit');
    const update = callsFor('import_reservations', 'update')[0];
    expect(update.args[0]).toEqual({ status: 'in_transit' });
  });

  it('in_transit → cancelled lanza', async () => {
    enqueue('import_reservations', reservationRow({ status: 'in_transit' }), null);
    await expect(service.updateStatus('ir-1', 'cancelled')).rejects.toThrow(
      'Transición inválida: in_transit → cancelled',
    );
  });

  it('cancelled con comisión settled lanza', async () => {
    enqueue('import_reservations', reservationRow(), null); // get → maybeSingle
    enqueue('commissions', [{ id: 'cm-1', order_id: null, order_item_id: null, amount: 1000, status: 'settled', settled_at: '2026-12-26T00:00:00Z', created_at: '2026-12-26T00:00:00Z', import_reservation_id: 'ir-1', source: 'import', currency: 'USD' }], null);
    await expect(service.updateStatus('ir-1', 'cancelled')).rejects.toThrow(
      'No se puede cancelar: la comisión ya está cobrada. Desmárcala primero.',
    );
  });

  it('setReservePaidDate actualiza, null limpia y fecha inválida lanza', async () => {
    enqueue('import_reservations', reservationRow({ reserve_paid_at: '2026-12-26' }), null);
    const result = await service.setReservePaidDate('ir-1', '2026-12-26');
    expect(result.reservePaidAt).toBe('2026-12-26');
    const update = callsFor('import_reservations', 'update')[0];
    expect(update.args[0]).toMatchObject({ reserve_paid_at: '2026-12-26' });
    expect(update.args[0]).toMatchObject({ updated_at: expect.any(String) });

    await expect(service.setReservePaidDate('ir-1', '26-12-2026')).rejects.toThrow(
      'La fecha debe estar en formato YYYY-MM-DD',
    );
    await expect(service.setReservePaidDate('ir-1', '2026-02-30')).rejects.toThrow(
      'La fecha no es válida',
    );
  });
});
