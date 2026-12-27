/**
 * Modelo de gasto del negocio y mapeo puro snake_case (Postgres) ↔ camelCase.
 * Soft delete vía `deleted_at` (ver expense.service.ts).
 */
import type { Currency } from '../money';

export interface Expense {
  id: string;
  category: string;
  amount: number;
  description?: string;
  /** Fecha del gasto en formato 'YYYY-MM-DD' (columna `date`). */
  expenseDate: string;
  /** Moneda del gasto; nunca se convierte. Gastos legados = USD. */
  currency: Currency;
  createdAt: string;
  updatedAt: string;
}

/** Datos editables de un gasto (sin id ni timestamps). */
export interface ExpenseInput {
  category: string;
  amount: number;
  description?: string;
  /** 'YYYY-MM-DD' */
  expenseDate: string;
  currency: Currency;
}

/** Fila cruda de la tabla `expenses` (snake_case, nullables de Postgres). */
export interface ExpenseRow {
  id: string;
  category: string;
  amount: number | string;
  description: string | null;
  expense_date: string;
  /** Columna añadida en `0004_wholesale.sql`; ausente hasta aplicar la migración. */
  currency?: string | null;
  created_at: string;
  updated_at: string;
}

/** Payload de escritura hacia la tabla `expenses`. */
export type ExpenseWriteRow = {
  [K in keyof ExpenseRow as K extends 'id' | 'created_at' | 'updated_at' ? never : K]:
    | ExpenseRow[K]
    | undefined;
};

/** Sugerencias de categoría para el formulario (texto libre permitido). */
export const EXPENSE_CATEGORY_SUGGESTIONS: readonly string[] = [
  'Compra',
  'Envío',
  'Publicidad',
  'Otro',
];

const EMPTY_TO_UNDEFINED = (v: string | null): string | undefined =>
  v === null || v === '' ? undefined : v;

/** Mapea una fila de Supabase a la entidad de dominio. Función pura. */
export function mapExpense(row: ExpenseRow): Expense {
  return {
    id: row.id,
    category: row.category,
    amount: Number(row.amount),
    description: EMPTY_TO_UNDEFINED(row.description),
    expenseDate: row.expense_date,
    currency: row.currency === 'CUP' ? 'CUP' : 'USD',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Convierte input de dominio al payload snake_case para insert/update. */
export function toExpenseRow(input: ExpenseInput): ExpenseWriteRow {
  return {
    category: input.category.trim(),
    amount: input.amount,
    description: input.description?.trim() || null,
    expense_date: input.expenseDate,
    currency: input.currency,
  };
}

/**
 * Date → 'YYYY-MM-DD' usando la fecha LOCAL (sin corrimiento de timezone,
 * a diferencia de `toISOString().slice(0,10)`).
 */
export function toDateInputValue(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 'YYYY-MM-DD' → Date local a medianoche. Evita el desfase de `new Date('YYYY-MM-DD')` (UTC). */
export function parseDateInputValue(v: string): Date {
  const [y, m, d] = v.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}
