/**
 * Dominio puro de estafadores: normalización de teléfonos, validación de
 * reportes, búsqueda en memoria y mapeos fila/dominio. Los teléfonos
 * normalizados se calculan SIEMPRE a partir de los teléfonos crudos.
 */

export interface Scammer {
  id: string;
  name: string;
  phones: string[];
  phonesNormalized: string[];
  address?: string;
  details?: string;
  reportedBy?: string;
  /** Fecha del reporte 'YYYY-MM-DD'. */
  reportedAt: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface ScammerInput {
  name: string;
  phones: string[];
  address?: string;
  details?: string;
  reportedBy?: string;
  /** Fecha del reporte 'YYYY-MM-DD'. */
  reportedAt: string;
}

export interface ScammerRow {
  id: string;
  name: string;
  phones: string[] | null;
  phones_normalized: string[] | null;
  address: string | null;
  details: string | null;
  reported_by: string | null;
  reported_at: string;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface ScammerWriteRow {
  name: string;
  phones: string[];
  phones_normalized: string[];
  address: string | null;
  details: string | null;
  reported_by: string | null;
  reported_at: string;
}

/**
 * Normaliza un teléfono para comparar: quita espacios, guiones, paréntesis,
 * puntos y un `+` inicial; si queda `53` + 8 dígitos (celular cubano con
 * prefijo país) quita el `53`. No elimina otros caracteres (así
 * `isValidPhone` rechaza texto inválido). Idempotente.
 */
export function normalizePhone(raw: string): string {
  let value = raw.replace(/[\s\-().]/g, '');
  if (value.startsWith('+')) value = value.slice(1);
  if (/^53\d{8}$/.test(value)) value = value.slice(2);
  return value;
}

/** Normaliza cada teléfono, descarta vacíos y deduplica preservando el orden. */
export function normalizePhones(phones: readonly string[]): string[] {
  const result: string[] = [];
  for (const phone of phones) {
    const normalized = normalizePhone(phone);
    if (normalized && !result.includes(normalized)) result.push(normalized);
  }
  return result;
}

/** Teléfono normalizado válido: de 6 a 15 dígitos. */
export function isValidPhone(normalized: string): boolean {
  return /^\d{6,15}$/.test(normalized);
}

/** true si `value` es una fecha real en formato 'YYYY-MM-DD'. */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

/** Formatea 'YYYY-MM-DD' como 'DD/MM/YYYY'; vacío o inválido → '—'. */
export function formatReportedDate(value: string): string {
  if (!isValidIsoDate(value)) return '—';
  const [y, m, d] = value.split('-');
  return `${d}/${m}/${y}`;
}

/** Valida un reporte; lista vacía = válido. */
export function validateScammerInput(input: ScammerInput): string[] {
  const errors: string[] = [];
  if (!input.name || !input.name.trim()) {
    errors.push('El nombre es obligatorio');
  }
  const normalized = normalizePhones(input.phones ?? []);
  if (normalized.length === 0) {
    errors.push('Agrega al menos un teléfono');
  } else if (normalized.some((p) => !isValidPhone(p))) {
    errors.push('Teléfono inválido: usa entre 6 y 15 dígitos');
  }
  if (!isValidIsoDate(input.reportedAt)) {
    errors.push('La fecha del reporte es inválida');
  }
  return errors;
}

/**
 * Busca en memoria por texto (nombre, dirección, detalles o reportado por) o
 * por teléfono si el query normalizado es solo dígitos. Query vacía coincide.
 */
export function matchesScammerQuery(scammer: Scammer, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const textFields = [scammer.name, scammer.address, scammer.details, scammer.reportedBy];
  if (textFields.some((field) => (field ?? '').toLowerCase().includes(q))) {
    return true;
  }
  const phoneQuery = normalizePhone(query);
  if (/^\d+$/.test(phoneQuery)) {
    return scammer.phonesNormalized.some((phone) => phone.includes(phoneQuery));
  }
  return false;
}

function optionalText(value: string | null | undefined): string | undefined {
  if (value == null) return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/** Convierte una fila de Supabase en `Scammer`. */
export function mapScammer(row: ScammerRow): Scammer {
  return {
    id: row.id,
    name: row.name,
    phones: row.phones ?? [],
    phonesNormalized: row.phones_normalized ?? [],
    address: optionalText(row.address),
    details: optionalText(row.details),
    reportedBy: optionalText(row.reported_by),
    reportedAt: row.reported_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? undefined,
  };
}

/** Convierte un input en columnas escribibles (recorta y calcula normalizados). */
export function toScammerRow(input: ScammerInput): ScammerWriteRow {
  const phones = input.phones.map((phone) => phone.trim()).filter((phone) => phone.length > 0);
  const nullable = (value?: string): string | null => {
    const trimmed = value?.trim() ?? '';
    return trimmed ? trimmed : null;
  };
  return {
    name: input.name.trim(),
    phones,
    phones_normalized: normalizePhones(input.phones),
    address: nullable(input.address),
    details: nullable(input.details),
    reported_by: nullable(input.reportedBy),
    reported_at: input.reportedAt,
  };
}
