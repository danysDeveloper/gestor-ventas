import { vi } from 'vitest';
import { supabase } from '../../core/supabase.client';
import type { FollowUpInput, FollowUpRow } from '../../core/follow-up';
import { FollowUpService } from './follow-up.service';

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
      eq: rec('eq'),
      is: rec('is'),
      order: rec('order'),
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

const followUpRow = (over: Partial<FollowUpRow> = {}): FollowUpRow => ({
  id: 'f-1',
  customer_id: 'c-1',
  order_id: null,
  customer_name: 'María López',
  phone: '+53 5555-1234',
  kind: 'postventa',
  subject: 'Camiseta',
  note: 'Todo bien',
  status: 'pendiente',
  next_contact_date: '2027-01-05',
  created_at: '2026-12-30T10:00:00Z',
  updated_at: '2026-12-30T10:00:00Z',
  deleted_at: null,
  ...over,
});

const validInput = (over: Partial<FollowUpInput> = {}): FollowUpInput => ({
  customerName: 'María López',
  phone: '+53 5555-1234',
  kind: 'postventa',
  subject: 'Camiseta',
  note: 'Todo bien',
  status: 'pendiente',
  nextContactDate: '2027-01-05',
  ...over,
});

describe('FollowUpService', () => {
  let service: FollowUpService;

  beforeEach(() => {
    state.queues.clear();
    state.calls.length = 0;
    vi.spyOn(supabase, 'from').mockImplementation(
      (table: string) => mocks.createBuilder(table) as never,
    );
    service = new FollowUpService();
  });

  afterEach(() => vi.restoreAllMocks());

  it('list consulta no eliminados ordenados por creación descendente', async () => {
    enqueue('follow_ups', [followUpRow(), followUpRow({ id: 'f-2', customer_name: 'Otro' })]);

    const result = await service.list();

    expect(result.map((f) => f.id)).toEqual(['f-1', 'f-2']);
    expect(result[0].nextContactDate).toBe('2027-01-05');
    expect(callsFor('follow_ups', 'is')[0].args).toEqual(['deleted_at', null]);
    expect(callsFor('follow_ups', 'order')[0].args).toEqual([
      'created_at',
      { ascending: false },
    ]);
  });

  it('get busca por id excluyendo eliminados', async () => {
    enqueue('follow_ups', followUpRow());
    const result = await service.get('f-1');
    expect(result?.id).toBe('f-1');
    expect(callsFor('follow_ups', 'eq')[0].args).toEqual(['id', 'f-1']);
    expect(callsFor('follow_ups', 'maybeSingle')).toHaveLength(1);
  });

  it('create inválido lanza sin llamar a Supabase', async () => {
    await expect(service.create(validInput({ customerName: ' ' }))).rejects.toThrow(
      'El nombre del cliente es obligatorio',
    );
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it('create inserta columnas snake_case recortadas', async () => {
    enqueue('follow_ups', followUpRow({ id: 'f-new' }));

    const result = await service.create(
      validInput({ customerName: '  María López ', orderId: 'o-1' }),
    );

    const insert = callsFor('follow_ups', 'insert')[0].args[0] as Record<string, unknown>;
    expect(insert).toEqual({
      customer_id: null,
      order_id: 'o-1',
      customer_name: 'María López',
      phone: '+53 5555-1234',
      kind: 'postventa',
      subject: 'Camiseta',
      note: 'Todo bien',
      status: 'pendiente',
      next_contact_date: '2027-01-05',
    });
    expect(result.id).toBe('f-new');
  });

  it('update valida, actualiza y filtra por id', async () => {
    enqueue('follow_ups', followUpRow({ status: 'resuelto' }));

    const result = await service.update('f-1', validInput({ status: 'resuelto' }));

    expect(result.status).toBe('resuelto');
    const update = callsFor('follow_ups', 'update')[0].args[0] as Record<string, unknown>;
    expect(update['status']).toBe('resuelto');
    expect(typeof update['updated_at']).toBe('string');
    expect(callsFor('follow_ups', 'eq')[0].args).toEqual(['id', 'f-1']);

    await expect(service.update('f-1', validInput({ nextContactDate: 'x' }))).rejects.toThrow(
      'La fecha de próximo contacto es inválida',
    );
  });

  it('updateStatus actualiza solo status y updated_at del seguimiento activo', async () => {
    enqueue('follow_ups', null);

    await service.updateStatus('f-1', 'contactado');

    const update = callsFor('follow_ups', 'update')[0].args[0] as Record<string, unknown>;
    expect(Object.keys(update).sort()).toEqual(['status', 'updated_at']);
    expect(update['status']).toBe('contactado');
    expect(callsFor('follow_ups', 'eq')[0].args).toEqual(['id', 'f-1']);
    expect(callsFor('follow_ups', 'is')[0].args).toEqual(['deleted_at', null]);

    await expect(service.updateStatus('f-1', 'otro' as never)).rejects.toThrow(
      'El estado no es válido',
    );
  });

  it('remove hace borrado lógico', async () => {
    enqueue('follow_ups', null);

    await service.remove('f-1');

    const update = callsFor('follow_ups', 'update')[0].args[0] as Record<string, unknown>;
    expect(typeof update['deleted_at']).toBe('string');
    expect(callsFor('follow_ups', 'eq')[0].args).toEqual(['id', 'f-1']);
  });

  it('propaga errores de Supabase', async () => {
    enqueue('follow_ups', null, { message: 'boom' });
    await expect(service.list()).rejects.toThrow('boom');
  });
});
