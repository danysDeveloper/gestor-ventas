import Swal from 'sweetalert2/dist/sweetalert2.esm.all.js';
import type { SweetAlertResult } from 'sweetalert2';
import type { FollowUp } from '../../core/follow-up';
import { escapeHtml } from '../../shared/ui/scammer-alert';
import { promoteToTopLayer } from '../../shared/ui/swal';

/** HTML del aviso con los encargos que coinciden con el producto nuevo. */
export function buildEncargoAlertHtml(followUps: FollowUp[], productName: string): string {
  const items = followUps.map((f) => {
    const lines: string[] = [`<strong>${escapeHtml(f.customerName)}</strong>`];
    if (f.phone) lines.push(`Teléfono: ${escapeHtml(f.phone)}`);
    if (f.subject) lines.push(`Busca: ${escapeHtml(f.subject)}`);
    return `<li>${lines.join('<br>')}</li>`;
  });
  return (
    `<p>Estos usuarios te están encargando «${escapeHtml(productName)}»:</p>` +
    `<ul>${items.join('')}</ul>`
  );
}

/**
 * Aviso tras crear un producto que coincide con encargos activos.
 * Botones «Cancelar» e «Ir a seguimiento». Devuelve `true` solo si el usuario
 * pulsa «Ir a seguimiento».
 */
export function showEncargoAlert(followUps: FollowUp[], productName: string): Promise<boolean> {
  return Swal.fire({
    icon: 'info',
    title: 'Hay encargos para este producto',
    html: buildEncargoAlertHtml(followUps, productName),
    confirmButtonText: 'Ir a seguimiento',
    cancelButtonText: 'Cancelar',
    showCancelButton: true,
    reverseButtons: true,
    focusCancel: true,
    allowOutsideClick: false,
    didOpen: (popup) => promoteToTopLayer(popup),
  }).then((result: SweetAlertResult) => result.isConfirmed);
}
