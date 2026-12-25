/**
 * Modelo de proveedor y mapeo puro snake_case (Postgres) ↔ camelCase (app).
 */

export interface Supplier {
  id: string;
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

/** Datos editables de un proveedor (sin id ni timestamps). */
export interface SupplierInput {
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  notes?: string;
}

/** Fila cruda de la tabla `suppliers` (snake_case, nullables de Postgres). */
export interface SupplierRow {
  id: string;
  name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/** Payload de escritura hacia la tabla `suppliers`. */
export type SupplierWriteRow = {
  [K in keyof SupplierRow as K extends 'id' | 'created_at' | 'updated_at' ? never : K]:
    | SupplierRow[K]
    | undefined;
};

const EMPTY_TO_UNDEFINED = (v: string | null): string | undefined =>
  v === null || v === '' ? undefined : v;

/** Mapea una fila de Supabase a la entidad de dominio. Función pura. */
export function mapSupplier(row: SupplierRow): Supplier {
  return {
    id: row.id,
    name: row.name,
    contactName: EMPTY_TO_UNDEFINED(row.contact_name),
    phone: EMPTY_TO_UNDEFINED(row.phone),
    email: EMPTY_TO_UNDEFINED(row.email),
    notes: EMPTY_TO_UNDEFINED(row.notes),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Convierte input de dominio al payload snake_case para insert/update. */
export function toSupplierRow(input: SupplierInput): SupplierWriteRow {
  return {
    name: input.name,
    contact_name: input.contactName ?? null,
    phone: input.phone ?? null,
    email: input.email ?? null,
    notes: input.notes ?? null,
  };
}
