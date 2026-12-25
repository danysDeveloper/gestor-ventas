import { Injectable } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import {
  mapChannel,
  toChannelRow,
  type Channel,
  type ChannelInput,
  type ChannelRow,
} from '../../core/models/channel.model';

@Injectable({ providedIn: 'root' })
export class ChannelsService {
  private readonly table = () => supabase.from('channels');

  /** Lista canales activos (deleted_at IS NULL), ordenados por nombre. */
  async list(): Promise<Channel[]> {
    const { data, error } = await this.table()
      .select('*')
      .is('deleted_at', null)
      .order('name', { ascending: true });
    if (error) throw error;
    return ((data ?? []) as ChannelRow[]).map(mapChannel);
  }

  async get(id: string): Promise<Channel | null> {
    const { data, error } = await this.table()
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw error;
    return data ? mapChannel(data as ChannelRow) : null;
  }

  async create(data: ChannelInput): Promise<Channel> {
    const { data: row, error } = await this.table()
      .insert(toChannelRow(data))
      .select('*')
      .single();
    if (error) throw error;
    return mapChannel(row as ChannelRow);
  }

  async update(id: string, data: ChannelInput): Promise<Channel> {
    const { data: row, error } = await this.table()
      .update({ ...toChannelRow(data), updated_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null)
      .select('*')
      .single();
    if (error) throw error;
    return mapChannel(row as ChannelRow);
  }

  /** Soft delete: marca deleted_at = now(). */
  async remove(id: string): Promise<void> {
    const { error } = await this.table()
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null);
    if (error) throw error;
  }
}
