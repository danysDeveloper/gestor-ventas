import Swal from 'sweetalert2/dist/sweetalert2.esm.all.js';
import type { SweetAlertOptions, SweetAlertResult } from 'sweetalert2';

/**
 * Pasa el contenedor de SweetAlert2 a la capa superior (popover manual) para
 * que se pinte por encima de un `<dialog>` modal abierto. Si el navegador no
 * soporta popovers, queda con su z-index normal.
 */
export function promoteToTopLayer(popup: HTMLElement): void {
  const container = popup.parentElement;
  if (!container) return;

  // Un <dialog> modal vuelve inerte todo lo que queda fuera de él. Movemos el
  // contenedor dentro del diálogo abierto para que sus botones respondan.
  let modal: Element | null = null;
  try {
    modal = document.querySelector('dialog:modal');
  } catch {
    modal = null;
  }
  if (!modal) {
    const open = document.querySelectorAll('dialog[open]');
    modal = open.length > 0 ? open[open.length - 1] : null;
  }
  if (modal && !modal.contains(container)) modal.appendChild(container);

  const el = container as HTMLElement & { showPopover?: () => void };
  if (typeof el.showPopover !== 'function') return;
  try {
    container.setAttribute('popover', 'manual');
    el.showPopover();
  } catch {
    container.removeAttribute('popover');
  }
}

/**
 * Confirmación con SweetAlert2 (reemplaza el `confirm()` nativo).
 *
 * Devuelve `true` solo si el usuario confirma (botón de acción).
 * Cancelar o Esc devuelven `false`. Un clic fuera no cierra la alerta.
 */
export function confirmAction(options: SweetAlertOptions): Promise<boolean> {
  return Swal.fire({ allowOutsideClick: false, ...options }).then(
    (result: SweetAlertResult) => result.isConfirmed,
  );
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
    didOpen: (popup) => promoteToTopLayer(popup),
  });
}
