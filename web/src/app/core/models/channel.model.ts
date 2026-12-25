/**
 * Modelo de canal de venta y mapeo puro snake_case (Postgres) ↔ camelCase (app).
 */

export interface Channel {
  id: string;
  name: string;
  notes?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Datos editables de un canal (sin id ni timestamps). */
export interface ChannelInput {
  name: string;
  notes?: string;
  active: boolean;
}

/** Fila cruda de la tabla `channels` (snake_case, nullables de Postgres). */
export interface ChannelRow {
  id: string;
  name: string;
  notes: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

/** Payload de escritura hacia la tabla `channels`. */
export type ChannelWriteRow = {
  [K in keyof ChannelRow as K extends 'id' | 'created_at' | 'updated_at' ? never : K]:
    | ChannelRow[K]
    | undefined;
};

const EMPTY_TO_UNDEFINED = (v: string | null): string | undefined =>
  v === null || v === '' ? undefined : v;

/** Mapea una fila de Supabase a la entidad de dominio. Función pura. */
export function mapChannel(row: ChannelRow): Channel {
  return {
    id: row.id,
    name: row.name,
    notes: EMPTY_TO_UNDEFINED(row.notes),
    active: row.active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Convierte input de dominio al payload snake_case para insert/update. */
export function toChannelRow(input: ChannelInput): ChannelWriteRow {
  return {
    name: input.name,
    notes: input.notes ?? null,
    active: input.active,
  };
}
