import Swal from 'sweetalert2/dist/sweetalert2.esm.all.js';
import type { SweetAlertResult } from 'sweetalert2';
import { formatReportedDate, type Scammer } from '../../core/scammer';
import { promoteToTopLayer } from './swal';

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escapa `&`, `<`, `>`, `"` y `'` en una sola pasada para insertar texto
 * no confiable en el HTML de SweetAlert2 sin riesgo de XSS.
 */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/**
 * HTML de la alerta con todos los reportes coincidentes. Todos los valores
 * pasan por `escapeHtml`; los campos opcionales vacíos se omiten.
 */
export function buildScammerAlertHtml(scammers: Scammer[]): string {
  const items = scammers.map((scammer) => {
    const lines: string[] = [
      `<strong>${escapeHtml(scammer.name)}</strong>`,
      `Teléfonos: ${scammer.phones.map(escapeHtml).join(', ')}`,
    ];
    if (scammer.address) lines.push(`Dirección: ${escapeHtml(scammer.address)}`);
    if (scammer.details) lines.push(`Detalles: ${escapeHtml(scammer.details)}`);
    if (scammer.reportedBy) lines.push(`Reportado por: ${escapeHtml(scammer.reportedBy)}`);
    lines.push(`Fecha del reporte: ${escapeHtml(formatReportedDate(scammer.reportedAt))}`);
    return `<li>${lines.join('<br>')}</li>`;
  });
  return `<p>Se encontró el teléfono en la lista de estafadores:</p><ul>${items.join('')}</ul>`;
}

/**
 * Muestra la alerta de coincidencia con botones «Continuar» / «Cancelar».
 * Devuelve `true` solo si el usuario pulsa «Continuar» (false al cancelar o
 * con Esc). Un clic fuera no cierra la alerta.
 */
export function showScammerAlert(scammers: Scammer[]): Promise<boolean> {
  return Swal.fire({
    icon: 'warning',
    title: 'Teléfono reportado como estafador',
    html: buildScammerAlertHtml(scammers),
    confirmButtonText: 'Continuar',
    cancelButtonText: 'Cancelar',
    showCancelButton: true,
    reverseButtons: true,
    focusCancel: true,
    allowOutsideClick: false,
    didOpen: (popup) => promoteToTopLayer(popup),
  }).then((result: SweetAlertResult) => result.isConfirmed);
}
