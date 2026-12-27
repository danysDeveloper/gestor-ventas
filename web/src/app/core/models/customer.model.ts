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
  /** MIPYME: requisito para reservar importaciones. */
  isMipyme: boolean;
  /** Permiso de importación: junto con isMipyme habilita la reserva. */
  hasImportPermit: boolean;
  /** Nº del permiso de importación (opcional aunque el permiso esté marcado). */
  importPermitNumber?: string;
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
  isMipyme?: boolean;
  hasImportPermit?: boolean;
  importPermitNumber?: string;
}

/** Fila cruda de la tabla `customers` (snake_case, nullables de Postgres). */
export interface CustomerRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  /** Columnas añadidas en `0004_wholesale.sql`; ausentes hasta aplicar la migración. */
  is_mipyme?: boolean | null;
  has_import_permit?: boolean | null;
  import_permit_number?: string | null;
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
    isMipyme: Boolean(row.is_mipyme),
    hasImportPermit: Boolean(row.has_import_permit),
    importPermitNumber: EMPTY_TO_UNDEFINED(row.import_permit_number ?? null),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Convierte input de dominio al payload snake_case para insert/update. */
export function toCustomerRow(input: CustomerInput): CustomerWriteRow {
  const hasImportPermit = Boolean(input.hasImportPermit);
  return {
    name: input.name,
    phone: input.phone ?? null,
    email: input.email ?? null,
    address: input.address ?? null,
    notes: input.notes ?? null,
    is_mipyme: Boolean(input.isMipyme),
    has_import_permit: hasImportPermit,
    // Sin permiso marcado el nº no se guarda.
    import_permit_number: hasImportPermit ? input.importPermitNumber?.trim() || null : null,
  };
}
