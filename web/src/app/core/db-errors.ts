/**
 * Helpers para interpretar errores de supabase-js / PostgREST.
 */

/**
 * Detecta violación de constraint UNIQUE de Postgres (SQLSTATE 23505).
 * PostgREST la expone como `error.code === '23505'`.
 */
export function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null | undefined)?.code === '23505';
}
