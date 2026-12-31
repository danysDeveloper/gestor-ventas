/**
 * Dominio puro de Seguimiento: seguimiento de clientes que ya compraron
 * (postventa) o que buscan algo (encargo). Validación, búsqueda, orden y
 * mapeos fila/dominio.
 */

export type FollowUpKind = 'postventa' | 'encargo';

export type FollowUpStatus = 'pendiente' | 'contactado' | 'resuelto';

export const FOLLOW_UP_KINDS: readonly FollowUpKind[] = ['postventa', 'encargo'];
export const FOLLOW_UP_STATUSES: readonly FollowUpStatus[] = [
  'pendiente',
  'contactado',
  'resuelto',
];

export const FOLLOW_UP_KIND_LABELS: Record<FollowUpKind, string> = {
  postventa: 'Postventa',
  encargo: 'Encargo',
};

export const FOLLOW_UP_STATUS_LABELS: Record<FollowUpStatus, string> = {
  pendiente: 'Pendiente',
  contactado: 'Contactado',
  resuelto: 'Resuelto',
};

export interface FollowUp {
  id: string;
  customerId?: string;
  orderId?: string;
  customerName: string;
  phone?: string;
  kind: FollowUpKind;
  /** Qué compró (postventa) o qué busca (encargo). */
  subject?: string;
  note?: string;
  status: FollowUpStatus;
  /** Fecha 'YYYY-MM-DD' del próximo contacto. */
  nextContactDate?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface FollowUpInput {
  customerId?: string;
  orderId?: string;
  customerName: string;
  phone?: string;
  kind: FollowUpKind;
  subject?: string;
  note?: string;
  status: FollowUpStatus;
  nextContactDate?: string;
}

/** Datos para precargar un seguimiento nuevo desde un pedido o un cliente. */
export interface FollowUpPrefill {
  customerId?: string;
  orderId?: string;
  customerName?: string;
  phone?: string;
  kind?: FollowUpKind;
  subject?: string;
}

export interface FollowUpRow {
  id: string;
  customer_id: string | null;
  order_id: string | null;
  customer_name: string;
  phone: string | null;
  kind: FollowUpKind;
  subject: string | null;
  note: string | null;
  status: FollowUpStatus;
  next_contact_date: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface FollowUpWriteRow {
  customer_id: string | null;
  order_id: string | null;
  customer_name: string;
  phone: string | null;
  kind: FollowUpKind;
  subject: string | null;
  note: string | null;
  status: FollowUpStatus;
  next_contact_date: string | null;
}

/** true si `value` es una fecha real en formato 'YYYY-MM-DD'. */
export function isValidFollowUpDate(value: string): boolean {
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
export function formatFollowUpDate(value: string | undefined): string {
  if (!value || !isValidFollowUpDate(value)) return '—';
  const [y, m, d] = value.split('-');
  return `${d}/${m}/${y}`;
}

export function isFollowUpKind(value: string): value is FollowUpKind {
  return (FOLLOW_UP_KINDS as readonly string[]).includes(value);
}

export function isFollowUpStatus(value: string): value is FollowUpStatus {
  return (FOLLOW_UP_STATUSES as readonly string[]).includes(value);
}

/** Valida un seguimiento; lista vacía = válido. */
export function validateFollowUpInput(input: FollowUpInput): string[] {
  const errors: string[] = [];
  if (!input.customerName || !input.customerName.trim()) {
    errors.push('El nombre del cliente es obligatorio');
  }
  if (!isFollowUpKind(input.kind)) {
    errors.push('El tipo no es válido');
  }
  if (!isFollowUpStatus(input.status)) {
    errors.push('El estado no es válido');
  }
  if (input.nextContactDate && !isValidFollowUpDate(input.nextContactDate)) {
    errors.push('La fecha de próximo contacto es inválida');
  }
  return errors;
}

/** Busca por texto (cliente, teléfono, qué compró/busca, nota) o por dígitos de teléfono. */
export function matchesFollowUpQuery(followUp: FollowUp, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const textFields = [followUp.customerName, followUp.phone, followUp.subject, followUp.note];
  if (textFields.some((field) => (field ?? '').toLowerCase().includes(q))) {
    return true;
  }
  const digits = q.replace(/[\s\-().+]/g, '');
  if (/^\d+$/.test(digits)) {
    const phone = (followUp.phone ?? '').replace(/[\s\-().+]/g, '');
    return phone.includes(digits);
  }
  return false;
}

const STATUS_ORDER: Record<FollowUpStatus, number> = {
  pendiente: 0,
  contactado: 1,
  resuelto: 2,
};

/** Activos primero; dentro de cada estado, próximo contacto más cercano y sin fecha al final. */
export function sortFollowUps(list: readonly FollowUp[]): FollowUp[] {
  return [...list].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      (a.nextContactDate ?? '9999-12-31').localeCompare(b.nextContactDate ?? '9999-12-31') ||
      b.createdAt.localeCompare(a.createdAt),
  );
}

/** Palabras clave normalizadas: minúsculas, sin acentos, solo letras y números. */
export function followUpKeywords(value: string | undefined): string[] {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0);
}

/**
 * true si el nombre del producto comparte al menos una palabra clave con el
 * texto buscado (ej. «Nano Loco AC» coincide con «Nano M5 internacional» por
 * la palabra «Nano»).
 */
export function matchesProductName(subject: string | undefined, productName: string): boolean {
  const wanted = followUpKeywords(subject);
  if (wanted.length === 0) return false;
  const productWords = new Set(followUpKeywords(productName));
  return wanted.some((word) => productWords.has(word));
}

/** Encargos activos (no resueltos) cuyo texto buscado coincide con el producto. */
export function findMatchingEncargos(
  followUps: readonly FollowUp[],
  productName: string,
): FollowUp[] {
  return followUps.filter(
    (f) =>
      f.kind === 'encargo' &&
      f.status !== 'resuelto' &&
      matchesProductName(f.subject, productName),
  );
}

/** Aviso de vencido: activo y con fecha de próximo contacto anterior a hoy. */
export function isOverdue(
  followUp: Pick<FollowUp, 'status' | 'nextContactDate'>,
  todayIso: string,
): boolean {
  if (followUp.status === 'resuelto' || !followUp.nextContactDate) return false;
  return followUp.nextContactDate < todayIso;
}

function optionalText(value: string | null | undefined): string | undefined {
  if (value == null) return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/** Convierte una fila de Supabase en `FollowUp`. */
export function mapFollowUp(row: FollowUpRow): FollowUp {
  return {
    id: row.id,
    customerId: optionalText(row.customer_id),
    orderId: optionalText(row.order_id),
    customerName: row.customer_name,
    phone: optionalText(row.phone),
    kind: row.kind,
    subject: optionalText(row.subject),
    note: optionalText(row.note),
    status: row.status,
    nextContactDate: optionalText(row.next_contact_date),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? undefined,
  };
}

/** Convierte un input en columnas escribibles (recorta y vacía opcionales a null). */
export function toFollowUpRow(input: FollowUpInput): FollowUpWriteRow {
  const nullable = (value?: string): string | null => {
    const trimmed = value?.trim() ?? '';
    return trimmed ? trimmed : null;
  };
  return {
    customer_id: nullable(input.customerId),
    order_id: nullable(input.orderId),
    customer_name: input.customerName.trim(),
    phone: nullable(input.phone),
    kind: input.kind,
    subject: nullable(input.subject),
    note: nullable(input.note),
    status: input.status,
    next_contact_date: nullable(input.nextContactDate),
  };
}
