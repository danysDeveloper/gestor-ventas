import { Injectable, inject } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import {
  mapSupplier,
  toSupplierRow,
  type Supplier,
  type SupplierInput,
  type SupplierRow,
} from '../../core/models/supplier.model';

@Injectable({ providedIn: 'root' })
export class SupplierService {
  private readonly table = () => supabase.from('suppliers');

  /** Lista proveedores activos (deleted_at IS NULL), ordenados por nombre. */
  async list(): Promise<Supplier[]> {
    const { data, error } = await this.table()
      .select('*')
      .is('deleted_at', null)
      .order('name', { ascending: true });
    if (error) throw error;
    return ((data ?? []) as SupplierRow[]).map(mapSupplier);
  }

  async get(id: string): Promise<Supplier | null> {
    const { data, error } = await this.table()
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw error;
    return data ? mapSupplier(data as SupplierRow) : null;
  }

  async create(data: SupplierInput): Promise<Supplier> {
    const { data: row, error } = await this.table()
      .insert(toSupplierRow(data))
      .select('*')
      .single();
    if (error) throw error;
    return mapSupplier(row as SupplierRow);
  }

  async update(id: string, data: SupplierInput): Promise<Supplier> {
    const { data: row, error } = await this.table()
      .update({ ...toSupplierRow(data), updated_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null)
      .select('*')
      .single();
    if (error) throw error;
    return mapSupplier(row as SupplierRow);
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
