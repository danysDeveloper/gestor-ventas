import {
  FOLLOW_UP_KIND_LABELS,
  formatFollowUpDate,
  type FollowUp,
} from './follow-up';

export type NotificationType = 'follow-up';

export interface AppNotification {
  id: string;
  type: NotificationType;
  /** Nombre del cliente. */
  title: string;
  /** Tipo de seguimiento y qué compró o qué busca. */
  detail: string;
  /** «Hoy» o «Vencido · DD/MM/YYYY». */
  dateLabel: string;
  overdue: boolean;
  /** Ruta a la que lleva al hacer clic. */
  link: string;
}

/**
 * Notificaciones de seguimiento: activos (no resueltos) con próximo contacto
 * hoy o antes. Ordena por fecha más antigua primero y luego por cliente.
 */
export function buildFollowUpNotifications(
  followUps: readonly FollowUp[],
  todayIso: string,
): AppNotification[] {
  return followUps
    .filter(
      (f) =>
        f.status !== 'resuelto' &&
        !!f.nextContactDate &&
        f.nextContactDate <= todayIso,
    )
    .sort(
      (a, b) =>
        (a.nextContactDate ?? '').localeCompare(b.nextContactDate ?? '') ||
        a.customerName.localeCompare(b.customerName),
    )
    .map((f) => {
      const overdue = f.nextContactDate! < todayIso;
      const kind = FOLLOW_UP_KIND_LABELS[f.kind];
      return {
        id: `follow-up:${f.id}`,
        type: 'follow-up' as const,
        title: f.customerName,
        detail: f.subject ? `${kind} · ${f.subject}` : kind,
        dateLabel: overdue
          ? `Vencido · ${formatFollowUpDate(f.nextContactDate)}`
          : 'Hoy',
        overdue,
        link: '/follow-ups',
      };
    });
}
