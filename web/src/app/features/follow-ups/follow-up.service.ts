import { Injectable } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import {
  isFollowUpStatus,
  mapFollowUp,
  toFollowUpRow,
  validateFollowUpInput,
  type FollowUp,
  type FollowUpInput,
  type FollowUpRow,
  type FollowUpStatus,
} from '../../core/follow-up';

/**
 * Capa de datos de Seguimiento. El borrado es lógico (`deleted_at`) y
 * `list`/`get` excluyen los eliminados.
 */
@Injectable({ providedIn: 'root' })
export class FollowUpService {
  private readonly table = () => supabase.from('follow_ups');

  /** Seguimientos no eliminados, del más reciente al más antiguo. */
  async list(): Promise<FollowUp[]> {
    const { data, error } = await this.table()
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return ((data ?? []) as FollowUpRow[]).map(mapFollowUp);
  }

  async get(id: string): Promise<FollowUp | null> {
    const { data, error } = await this.table()
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapFollowUp(data as FollowUpRow) : null;
  }

  async create(input: FollowUpInput): Promise<FollowUp> {
    const errors = validateFollowUpInput(input);
    if (errors.length > 0) throw new Error(errors.join('. '));
    const { data, error } = await this.table()
      .insert(toFollowUpRow(input))
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('No se pudo crear el seguimiento');
    return mapFollowUp(data as FollowUpRow);
  }

  async update(id: string, input: FollowUpInput): Promise<FollowUp> {
    const errors = validateFollowUpInput(input);
    if (errors.length > 0) throw new Error(errors.join('. '));
    const { data, error } = await this.table()
      .update({ ...toFollowUpRow(input), updated_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('No se pudo actualizar el seguimiento');
    return mapFollowUp(data as FollowUpRow);
  }

  /** Actualiza solo el estado y `updated_at` del seguimiento activo. */
  async updateStatus(id: string, status: FollowUpStatus): Promise<void> {
    if (!isFollowUpStatus(status)) throw new Error('El estado no es válido');
    const { error } = await this.table()
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null);
    if (error) throw new Error(error.message);
  }

  /** Borrado lógico del seguimiento. */
  async remove(id: string): Promise<void> {
    const { error } = await this.table()
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null);
    if (error) throw new Error(error.message);
  }
}
