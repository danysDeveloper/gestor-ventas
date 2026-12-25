import { Injectable } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import {
  mapExpense,
  toExpenseRow,
  type Expense,
  type ExpenseInput,
  type ExpenseRow,
} from '../../core/models/expense.model';

/** Filtro opcional por rango de `expense_date` ('YYYY-MM-DD', inclusivo). */
export interface ExpenseFilter {
  from?: string;
  to?: string;
}

@Injectable({ providedIn: 'root' })
export class ExpenseService {
  private readonly table = () => supabase.from('expenses');

  /** Lista gastos activos (deleted_at IS NULL), más recientes primero. */
  async list(filter: ExpenseFilter = {}): Promise<Expense[]> {
    let query = this.table()
      .select('*')
      .is('deleted_at', null)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false });
    if (filter.from) query = query.gte('expense_date', filter.from);
    if (filter.to) query = query.lte('expense_date', filter.to);

    const { data, error } = await query;
    if (error) throw error;
    return ((data ?? []) as ExpenseRow[]).map(mapExpense);
  }

  async create(data: ExpenseInput): Promise<Expense> {
    const { data: row, error } = await this.table()
      .insert(toExpenseRow(data))
      .select('*')
      .single();
    if (error) throw error;
    return mapExpense(row as ExpenseRow);
  }

  async update(id: string, data: ExpenseInput): Promise<Expense> {
    const { data: row, error } = await this.table()
      .update({ ...toExpenseRow(data), updated_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null)
      .select('*')
      .single();
    if (error) throw error;
    return mapExpense(row as ExpenseRow);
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
