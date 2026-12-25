/**
 * Modelo de cliente y mapeo puro snake_case (Postgres) ↔ camelCase (app).
 */

export interface Customer {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

/** Datos editables de un cliente (sin id ni timestamps). */
export interface CustomerInput {
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
}

/** Fila cruda de la tabla `customers` (snake_case, nullables de Postgres). */
export interface CustomerRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/** Payload de escritura hacia la tabla `customers`. */
export type CustomerWriteRow = {
  [K in keyof CustomerRow as K extends 'id' | 'created_at' | 'updated_at' ? never : K]:
    | CustomerRow[K]
    | undefined;
};

const EMPTY_TO_UNDEFINED = (v: string | null): string | undefined =>
  v === null || v === '' ? undefined : v;

/** Mapea una fila de Supabase a la entidad de dominio. Función pura. */
export function mapCustomer(row: CustomerRow): Customer {
  return {
    id: row.id,
    name: row.name,
    phone: EMPTY_TO_UNDEFINED(row.phone),
    email: EMPTY_TO_UNDEFINED(row.email),
    address: EMPTY_TO_UNDEFINED(row.address),
    notes: EMPTY_TO_UNDEFINED(row.notes),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Convierte input de dominio al payload snake_case para insert/update. */
export function toCustomerRow(input: CustomerInput): CustomerWriteRow {
  return {
    name: input.name,
    phone: input.phone ?? null,
    email: input.email ?? null,
    address: input.address ?? null,
    notes: input.notes ?? null,
  };
}
