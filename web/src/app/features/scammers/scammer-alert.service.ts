import { Injectable, inject } from '@angular/core';
import { isValidPhone, normalizePhone } from '../../core/scammer';
import { showScammerAlert } from '../../shared/ui/scammer-alert';
import { showToast } from '../../shared/ui/swal';
import { ScammerService } from './scammer.service';

/**
 * Comprueba un teléfono contra la lista de estafadores antes de guardar una
 * venta. Nunca bloquea: sin teléfono, vacío o inválido devuelve `true` sin
 * consultar; ante un fallo de red avisa con un toast y deja continuar; con
 * coincidencias decide el usuario (Continuar = `true`, Cancelar = `false`).
 */
@Injectable({ providedIn: 'root' })
export class ScammerAlertService {
  private readonly scammerService = inject(ScammerService);

  async confirmIfReported(phone: string | null | undefined): Promise<boolean> {
    if (!phone) return true;
    const normalized = normalizePhone(phone);
    if (!normalized || !isValidPhone(normalized)) return true;

    try {
      const matches = await this.scammerService.findByPhones([phone]);
      if (matches.length === 0) return true;
      return await showScammerAlert(matches);
    } catch (error) {
      console.error('No se pudo comprobar la lista de estafadores', error);
      showToast('error', 'No se pudo comprobar la lista de estafadores');
      return true;
    }
  }
}
