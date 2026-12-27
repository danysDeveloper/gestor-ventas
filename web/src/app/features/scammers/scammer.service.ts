import { Injectable } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import {
  isValidPhone,
  mapScammer,
  normalizePhones,
  toScammerRow,
  validateScammerInput,
  type Scammer,
  type ScammerInput,
  type ScammerRow,
} from '../../core/scammer';

/**
 * Capa de datos de la lista privada de estafadores reportados.
 * `phones_normalized` se calcula siempre aquí a partir de `phones`; el
 * borrado es lógico (`deleted_at`) y `list`/`get`/`findByPhones` excluyen
 * los eliminados.
 */
@Injectable({ providedIn: 'root' })
export class ScammerService {
  private readonly table = () => supabase.from('scammers');

  /** Reportes no eliminados, del más reciente al más antiguo. */
  async list(): Promise<Scammer[]> {
    const { data, error } = await this.table()
      .select('*')
      .is('deleted_at', null)
      .order('reported_at', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return ((data ?? []) as ScammerRow[]).map(mapScammer);
  }

  async get(id: string): Promise<Scammer | null> {
    const { data, error } = await this.table()
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapScammer(data as ScammerRow) : null;
  }

  async create(input: ScammerInput): Promise<Scammer> {
    const errors = validateScammerInput(input);
    if (errors.length > 0) throw new Error(errors.join('. '));
    const { data, error } = await this.table()
      .insert(toScammerRow(input))
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('No se pudo crear el reporte');
    return mapScammer(data as ScammerRow);
  }

  async update(id: string, input: ScammerInput): Promise<Scammer> {
    const errors = validateScammerInput(input);
    if (errors.length > 0) throw new Error(errors.join('. '));
    const { data, error } = await this.table()
      .update(toScammerRow(input))
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('No se pudo actualizar el reporte');
    return mapScammer(data as ScammerRow);
  }

  /** Borrado lógico del reporte. */
  async remove(id: string): Promise<void> {
    const { error } = await this.table()
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw new Error(error.message);
  }

  /**
   * Busca reportes no eliminados cuyo `phones_normalized` solape con los
   * teléfonos dados (operador `&&` de Postgres vía `.overlaps`, índice GIN).
   * Normaliza y descarta teléfonos inválidos; si no queda ninguno, no consulta.
   */
  async findByPhones(phones: readonly string[]): Promise<Scammer[]> {
    const normalized = normalizePhones(phones).filter(isValidPhone);
    if (normalized.length === 0) return [];
    const { data, error } = await this.table()
      .select('*')
      .is('deleted_at', null)
      .overlaps('phones_normalized', normalized);
    if (error) throw new Error(error.message);
    return ((data ?? []) as ScammerRow[]).map(mapScammer);
  }
}
