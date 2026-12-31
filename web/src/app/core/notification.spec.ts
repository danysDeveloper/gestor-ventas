import type { FollowUp } from './follow-up';
import { buildFollowUpNotifications } from './notification';

const aFollowUp = (over: Partial<FollowUp> = {}): FollowUp => ({
  id: 'f1',
  customerName: 'María López',
  phone: '+53 5555-1234',
  kind: 'postventa',
  subject: 'Camiseta talla M',
  note: 'Preguntar si le quedó bien',
  status: 'pendiente',
  nextContactDate: '2027-01-05',
  createdAt: '2026-12-30T10:00:00Z',
  updatedAt: '2026-12-30T10:00:00Z',
  ...over,
});

describe('core/notification — notificaciones de seguimiento', () => {
  const today = '2027-01-05';

  it('incluye hoy y vencidos activos, excluye futuros, sin fecha y resueltos', () => {
    const result = buildFollowUpNotifications(
      [
        aFollowUp({ id: 'hoy', nextContactDate: today }),
        aFollowUp({ id: 'vencido', nextContactDate: '2027-01-02' }),
        aFollowUp({ id: 'futuro', nextContactDate: '2027-01-06' }),
        aFollowUp({ id: 'sin-fecha', nextContactDate: undefined }),
        aFollowUp({ id: 'resuelto', nextContactDate: today, status: 'resuelto' }),
        aFollowUp({ id: 'resuelto-vencido', nextContactDate: '2027-01-01', status: 'resuelto' }),
        aFollowUp({ id: 'contactado', nextContactDate: today, status: 'contactado' }),
      ],
      today,
    );

    expect(result.map((n) => n.id)).toEqual([
      'follow-up:vencido',
      'follow-up:hoy',
      'follow-up:contactado',
    ]);
  });

  it('arma etiquetas, detalle y enlace', () => {
    const result = buildFollowUpNotifications(
      [
        aFollowUp({ id: 'a', nextContactDate: today }),
        aFollowUp({
          id: 'b',
          customerName: 'Ana',
          kind: 'encargo',
          subject: undefined,
          nextContactDate: '2027-01-01',
        }),
        aFollowUp({
          id: 'c',
          customerName: 'Luis',
          kind: 'encargo',
          subject: 'Bicicleta',
          nextContactDate: today,
        }),
      ],
      today,
    );

    const overdue = result.find((n) => n.id === 'follow-up:b');
    const todayItem = result.find((n) => n.id === 'follow-up:a');
    expect(overdue).toEqual({
      id: 'follow-up:b',
      type: 'follow-up',
      title: 'Ana',
      detail: 'Encargo',
      dateLabel: 'Vencido · 01/01/2027',
      overdue: true,
      link: '/follow-ups',
    });
    expect(todayItem).toMatchObject({
      detail: 'Postventa · Camiseta talla M',
      dateLabel: 'Hoy',
      overdue: false,
    });
    expect(todayItem?.title).toBe('María López');
    expect(result.find((n) => n.id === 'follow-up:c')).toMatchObject({
      detail: 'Encargo · Bicicleta',
      dateLabel: 'Hoy',
    });
  });
});
