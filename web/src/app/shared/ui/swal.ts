import Swal from 'sweetalert2/dist/sweetalert2.esm.all.js';
import type { SweetAlertOptions, SweetAlertResult } from 'sweetalert2';

/**
 * Confirmación con SweetAlert2 (reemplaza el `confirm()` nativo).
 *
 * Devuelve `true` solo si el usuario confirma (botón de acción).
 * Cancelar, Esc o cerrar el fondo devuelven `false`.
 */
export function confirmAction(options: SweetAlertOptions): Promise<boolean> {
  return Swal.fire(options).then((result: SweetAlertResult) => result.isConfirmed);
}

/**
 * Toast de notificación (reemplaza al ToastService propio).
 *
 * @param severity 'success' | 'error'
 * @param summary Texto visible del toast.
 * @param life Duración en ms (por defecto 3000).
 */
export function showToast(severity: 'success' | 'error', summary: string, life?: number): void {
  void Swal.fire({
    toast: true,
    icon: severity,
    title: summary,
    timer: life ?? 3000,
  });
}
