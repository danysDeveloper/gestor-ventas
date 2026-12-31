import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { FollowUp } from '../../core/follow-up';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

import { buildEncargoAlertHtml, showEncargoAlert } from './encargo-alert';

const encargo = (over: Partial<FollowUp> = {}): FollowUp => ({
  id: 'f-1',
  customerName: 'María López',
  phone: '+53 5555-1234',
  kind: 'encargo',
  subject: 'Nano',
  status: 'pendiente',
  createdAt: '2026-12-30T10:00:00Z',
  updatedAt: '2026-12-30T10:00:00Z',
  ...over,
});

describe('buildEncargoAlertHtml', () => {
  it('incluye el producto, cliente, teléfono y qué busca', () => {
    const html = buildEncargoAlertHtml([encargo()], 'Nano Loco AC');

    expect(html).toContain('<p>Estos usuarios te están encargando «Nano Loco AC»:</p>');
    expect(html).toContain('<strong>María López</strong>');
    expect(html).toContain('Teléfono: +53 5555-1234');
    expect(html).toContain('Busca: Nano');
  });

  it('escapa los campos y omite teléfono o texto buscado vacíos', () => {
    const html = buildEncargoAlertHtml(
      [encargo({ customerName: '<img src=x>', phone: undefined, subject: '<b>Nano</b>' })],
      'Nano <script>',
    );

    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;img src=x&gt;');
    expect(html).toContain('Busca: &lt;b&gt;Nano&lt;/b&gt;');
    expect(html).not.toContain('Teléfono');
  });
});

describe('showEncargoAlert', () => {
  beforeEach(() => {
    fireMock.mockReset();
  });

  it('muestra Cancelar e Ir a seguimiento y devuelve true si confirma', async () => {
    fireMock.mockResolvedValue({ isConfirmed: true });

    await expect(showEncargoAlert([encargo()], 'Nano Loco AC')).resolves.toBe(true);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Hay encargos para este producto',
        confirmButtonText: 'Ir a seguimiento',
        cancelButtonText: 'Cancelar',
        showCancelButton: true,
        reverseButtons: true,
        focusCancel: true,
        html: expect.stringContaining('María López'),
      }),
    );
  });

  it('devuelve false si cancela o cierra el aviso', async () => {
    fireMock.mockResolvedValue({ isConfirmed: false, isDismissed: true });

    await expect(showEncargoAlert([encargo()], 'Nano Loco AC')).resolves.toBe(false);
  });
});
