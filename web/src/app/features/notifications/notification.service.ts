import { Injectable, inject } from '@angular/core';
import { buildFollowUpNotifications, type AppNotification } from '../../core/notification';
import { FollowUpService } from '../follow-ups/follow-up.service';

/**
 * Centro de notificaciones de la campana. Por ahora el único tipo son los
 * seguimientos con próximo contacto hoy o vencido.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly followUps = inject(FollowUpService);

  async listDue(todayIso: string): Promise<AppNotification[]> {
    const followUps = await this.followUps.list();
    return buildFollowUpNotifications(followUps, todayIso);
  }
}
