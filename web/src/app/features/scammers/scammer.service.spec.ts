import { vi } from 'vitest';
import { supabase } from '../../core/supabase.client';
import type { ScammerInput, ScammerRow } from '../../core/scammer';
import { ScammerService } from './scammer.service';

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
      is: rec('is'),
      overlaps: rec('overlaps'),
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

const scammerRow = (over: Partial<ScammerRow> = {}): ScammerRow => ({
  id: 'sc-1',
  name: 'Juan Pérez',
  phones: ['+53 5555-1234'],
  phones_normalized: ['55551234'],
  address: 'Calle 1',
  details: 'No pagó',
  reported_by: 'Proveedor Uno',
  reported_at: '2026-12-26',
  created_at: '2026-12-26T10:00:00Z',
  updated_at: '2026-12-26T10:00:00Z',
  deleted_at: null,
  ...over,
});

const validInput = (over: Partial<ScammerInput> = {}): ScammerInput => ({
  name: 'Juan Pérez',
  phones: ['+53 5555-1234'],
  address: 'Calle 1',
  details: 'No pagó',
  reportedBy: 'Proveedor Uno',
  reportedAt: '2026-12-26',
  ...over,
});

describe('ScammerService', () => {
  let service: ScammerService;

  beforeEach(() => {
    state.queues.clear();
    state.calls.length = 0;
    vi.spyOn(supabase, 'from').mockImplementation(
      (table: string) => mocks.createBuilder(table) as never,
    );
    service = new ScammerService();
  });

  afterEach(() => vi.restoreAllMocks());

  describe('list', () => {
    it('consulta scammers no eliminados ordenados por fecha y creación descendente', async () => {
      enqueue('scammers', [scammerRow(), scammerRow({ id: 'sc-2', name: 'Otro' })]);

      const result = await service.list();

      expect(result.map((s) => s.id)).toEqual(['sc-1', 'sc-2']);
      expect(result[0].phonesNormalized).toEqual(['55551234']);
      expect(callsFor('scammers', 'select')[0].args).toEqual(['*']);
      expect(callsFor('scammers', 'is')[0].args).toEqual(['deleted_at', null]);
      expect(callsFor('scammers', 'order').map((c) => c.args)).toEqual([
        ['reported_at', { ascending: false }],
        ['created_at', { ascending: false }],
      ]);
    });

    it('lista vacía si no hay filas', async () => {
      enqueue('scammers', null);
      await expect(service.list()).resolves.toEqual([]);
    });

    it('propaga errores de Supabase', async () => {
      enqueue('scammers', null, { message: 'boom' });
      await expect(service.list()).rejects.toThrow('boom');
    });
  });

  describe('get', () => {
    it('busca por id excluyendo eliminados con maybeSingle', async () => {
      enqueue('scammers', scammerRow());

      const result = await service.get('sc-1');

      expect(result?.id).toBe('sc-1');
      expect(callsFor('scammers', 'eq')[0].args).toEqual(['id', 'sc-1']);
      expect(callsFor('scammers', 'is')[0].args).toEqual(['deleted_at', null]);
      expect(callsFor('scammers', 'maybeSingle')).toHaveLength(1);
    });

    it('devuelve null si no existe', async () => {
      enqueue('scammers', null);
      await expect(service.get('nope')).resolves.toBeNull();
    });
  });

  describe('create', () => {
    it('rechaza input sin nombre sin llamar a Supabase', async () => {
      await expect(service.create(validInput({ name: '   ' }))).rejects.toThrow(
        'El nombre es obligatorio',
      );
      expect(callsFor('scammers', 'insert')).toHaveLength(0);
    });

    it('rechaza teléfono inválido sin llamar a Supabase', async () => {
      await expect(service.create(validInput({ phones: ['12'] }))).rejects.toThrow(
        'Teléfono inválido: usa entre 6 y 15 dígitos',
      );
      expect(callsFor('scammers', 'insert')).toHaveLength(0);
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it('inserta columnas normalizadas, reported_by null si no se envía y devuelve el mapeo', async () => {
      enqueue(
        'scammers',
        scammerRow({ id: 'sc-new', reported_by: null, address: null, details: null }),
      );

      const result = await service.create({
        name: '  Juan Pérez ',
        phones: ['+53 5555-1234', '5555 1234'],
        reportedAt: '2026-12-26',
      });

      const insert = callsFor('scammers', 'insert')[0].args[0] as Record<string, unknown>;
      expect(insert).toEqual({
        name: 'Juan Pérez',
        phones: ['+53 5555-1234', '5555 1234'],
        phones_normalized: ['55551234'],
        address: null,
        details: null,
        reported_by: null,
        reported_at: '2026-12-26',
      });
      expect(result.id).toBe('sc-new');
      expect(result.address).toBeUndefined();
    });

    it('propaga errores de Supabase', async () => {
      enqueue('scammers', null, { message: 'insert falló' });
      await expect(service.create(validInput())).rejects.toThrow('insert falló');
    });
  });

  describe('update', () => {
    it('recalcula phones_normalized, recorta vacíos a null y filtra por id', async () => {
      enqueue(
        'scammers',
        scammerRow({ id: 'sc-1', address: null, details: null, reported_by: null }),
      );

      const result = await service.update('sc-1', {
        name: ' Juan Pérez ',
        phones: ['+53 6666-4321'],
        address: '   ',
        details: '',
        reportedBy: '',
        reportedAt: '2026-12-27',
      });

      const update = callsFor('scammers', 'update')[0].args[0] as Record<string, unknown>;
      expect(update).toEqual({
        name: 'Juan Pérez',
        phones: ['+53 6666-4321'],
        phones_normalized: ['66664321'],
        address: null,
        details: null,
        reported_by: null,
        reported_at: '2026-12-27',
      });
      expect(callsFor('scammers', 'eq')[0].args).toEqual(['id', 'sc-1']);
      expect(result.id).toBe('sc-1');
    });

    it('rechaza input inválido sin llamar a Supabase', async () => {
      await expect(service.update('sc-1', validInput({ phones: [] }))).rejects.toThrow(
        'Agrega al menos un teléfono',
      );
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it('propaga errores de Supabase', async () => {
      enqueue('scammers', null, { message: 'update falló' });
      await expect(service.update('sc-1', validInput())).rejects.toThrow('update falló');
    });
  });

  describe('remove', () => {
    it('hace borrado lógico con update({ deleted_at }) y eq(id), sin delete', async () => {
      enqueue('scammers', null);

      await service.remove('sc-1');

      const update = callsFor('scammers', 'update')[0].args[0] as Record<string, unknown>;
      expect(typeof update['deleted_at']).toBe('string');
      expect(Number.isNaN(Date.parse(update['deleted_at'] as string))).toBe(false);
      expect(callsFor('scammers', 'eq')[0].args).toEqual(['id', 'sc-1']);
      expect(callsFor('scammers', 'delete')).toHaveLength(0);
    });

    it('propaga errores de Supabase', async () => {
      enqueue('scammers', null, { message: 'delete falló' });
      await expect(service.remove('sc-1')).rejects.toThrow('delete falló');
    });
  });

  describe('findByPhones', () => {
    it('normaliza, filtra inválidos y consulta overlaps sobre phones_normalized', async () => {
      enqueue('scammers', [scammerRow()]);

      const result = await service.findByPhones(['+53 5555-1234', '5555 1234', 'x']);

      expect(result.map((s) => s.id)).toEqual(['sc-1']);
      expect(callsFor('scammers', 'select')[0].args).toEqual(['*']);
      expect(callsFor('scammers', 'is')[0].args).toEqual(['deleted_at', null]);
      expect(callsFor('scammers', 'overlaps')[0].args).toEqual([
        'phones_normalized',
        ['55551234'],
      ]);
    });

    it('devuelve [] sin consultar si no queda ningún teléfono válido', async () => {
      await expect(service.findByPhones(['', '12'])).resolves.toEqual([]);
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it('propaga errores de Supabase', async () => {
      enqueue('scammers', null, { message: 'overlaps falló' });
      await expect(service.findByPhones(['+53 5555-1234'])).rejects.toThrow('overlaps falló');
    });
  });
});
