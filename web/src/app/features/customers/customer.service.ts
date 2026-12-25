import { Injectable, inject } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import {
  mapCustomer,
  toCustomerRow,
  type Customer,
  type CustomerInput,
  type CustomerRow,
} from '../../core/models/customer.model';

@Injectable({ providedIn: 'root' })
export class CustomerService {
  private readonly table = () => supabase.from('customers');

  /** Lista clientes activos (deleted_at IS NULL), ordenados por nombre. */
  async list(): Promise<Customer[]> {
    const { data, error } = await this.table()
      .select('*')
      .is('deleted_at', null)
      .order('name', { ascending: true });
    if (error) throw error;
    return ((data ?? []) as CustomerRow[]).map(mapCustomer);
  }

  async get(id: string): Promise<Customer | null> {
    const { data, error } = await this.table()
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw error;
    return data ? mapCustomer(data as CustomerRow) : null;
  }

  async create(data: CustomerInput): Promise<Customer> {
    const { data: row, error } = await this.table()
      .insert(toCustomerRow(data))
      .select('*')
      .single();
    if (error) throw error;
    return mapCustomer(row as CustomerRow);
  }

  async update(id: string, data: CustomerInput): Promise<Customer> {
    const { data: row, error } = await this.table()
      .update({ ...toCustomerRow(data), updated_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null)
      .select('*')
      .single();
    if (error) throw error;
    return mapCustomer(row as CustomerRow);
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
