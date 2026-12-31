import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Scammer } from '../../core/scammer';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

import { buildScammerAlertHtml, escapeHtml, showScammerAlert } from './scammer-alert';

const scammer = (over: Partial<Scammer> = {}): Scammer => ({
  id: 'sc-1',
  name: 'Juan Pérez',
  phones: ['+53 5555-1234', '5555 1234'],
  phonesNormalized: ['55551234'],
  reportedAt: '2026-12-26',
  createdAt: '2026-12-26T10:00:00Z',
  updatedAt: '2026-12-26T10:00:00Z',
  ...over,
});

describe('escapeHtml', () => {
  it('escapa &, <, >, " y \' en una sola pasada', () => {
    expect(escapeHtml('&<>"\'')).toBe('&amp;&lt;&gt;&quot;&#39;');
  });

  it('no reinterpreta entidades ya escapadas', () => {
    expect(escapeHtml('&lt;')).toBe('&amp;lt;');
  });
});

describe('buildScammerAlertHtml', () => {
  it('incluye cabecera, nombre, teléfonos y fecha formateada', () => {
    const html = buildScammerAlertHtml([scammer()]);

    expect(html).toContain('<p>Se encontró el teléfono en la lista de estafadores:</p>');
    expect(html).toContain('<ul>');
    expect(html).toContain('<strong>Juan Pérez</strong>');
    expect(html).toContain('+53 5555-1234, 5555 1234');
    expect(html).toContain('Fecha del reporte: 26/12/2026');
  });

  it('escapa todos los campos y no permite inyectar HTML', () => {
    const html = buildScammerAlertHtml([
      scammer({
        name: '<img src=x onerror="alert(1)">',
        phones: ['<b>5555</b>'],
        address: '<script>alert(2)</script>',
        details: 'Detalle "peligroso"',
        reportedBy: "O'Brien <x>",
      }),
    ]);

    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(html).toContain('&lt;b&gt;5555&lt;/b&gt;');
    expect(html).toContain('&lt;script&gt;alert(2)&lt;/script&gt;');
    expect(html).toContain('Detalle &quot;peligroso&quot;');
    expect(html).toContain('O&#39;Brien &lt;x&gt;');
  });

  it('omite Dirección, Detalles y Reportado por cuando no existen', () => {
    const html = buildScammerAlertHtml([
      scammer({ address: undefined, details: undefined, reportedBy: undefined }),
    ]);

    expect(html).not.toContain('Dirección');
    expect(html).not.toContain('Detalles');
    expect(html).not.toContain('Reportado por');
    expect(html).toContain('Fecha del reporte: 26/12/2026');
  });

  it('pinta un <li> por cada reporte coincidente', () => {
    const html = buildScammerAlertHtml([
      scammer(),
      scammer({
        id: 'sc-2',
        name: 'Pedro Gómez',
        phones: ['+53 6666-4321'],
        address: 'Calle 2',
        details: 'Otro',
        reportedBy: 'Proveedor Dos',
        reportedAt: '2026-12-20',
      }),
    ]);

    expect(html.match(/<li>/g)?.length).toBe(2);
    expect(html).toContain('<strong>Pedro Gómez</strong>');
    expect(html).toContain('Dirección: Calle 2');
    expect(html).toContain('Detalles: Otro');
    expect(html).toContain('Reportado por: Proveedor Dos');
    expect(html).toContain('Fecha del reporte: 20/12/2026');
  });
});

describe('showScammerAlert', () => {
  beforeEach(() => {
    fireMock.mockReset();
  });

  it('devuelve true si el usuario confirma (Continuar)', async () => {
    fireMock.mockResolvedValue({ isConfirmed: true });

    await expect(showScammerAlert([scammer()])).resolves.toBe(true);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        icon: 'warning',
        title: 'Teléfono reportado como estafador',
        confirmButtonText: 'Continuar',
        cancelButtonText: 'Cancelar',
        showCancelButton: true,
        reverseButtons: true,
        focusCancel: true,
        html: expect.stringContaining('<strong>Juan Pérez</strong>'),
      }),
    );
  });

  it('devuelve false si cancela o descarta la alerta', async () => {
    fireMock.mockResolvedValue({ isConfirmed: false, isDismissed: true });

    await expect(showScammerAlert([scammer()])).resolves.toBe(false);
  });

  it('pasa el contenedor a la capa superior al abrirse (encima de un <dialog>)', async () => {
    const container = document.createElement('div');
    const showPopover = vi.fn();
    (container as unknown as { showPopover: () => void }).showPopover = showPopover;
    const popup = document.createElement('div');
    container.appendChild(popup);
    document.body.appendChild(container);

    fireMock.mockImplementation(async (options: { didOpen?: (p: HTMLElement) => void }) => {
      options.didOpen?.(popup);
      return { isConfirmed: true };
    });

    await showScammerAlert([scammer()]);

    expect(container.getAttribute('popover')).toBe('manual');
    expect(showPopover).toHaveBeenCalledTimes(1);
    container.remove();
  });

  it('mueve el contenedor dentro del diálogo abierto para que no quede inerte', async () => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.appendChild(dialog);
    const container = document.createElement('div');
    const popup = document.createElement('div');
    container.appendChild(popup);
    document.body.appendChild(container);
    (container as unknown as { showPopover: () => void }).showPopover = vi.fn();

    fireMock.mockImplementation(async (options: { didOpen?: (p: HTMLElement) => void }) => {
      options.didOpen?.(popup);
      return { isConfirmed: true };
    });

    await showScammerAlert([scammer()]);

    expect(container.parentElement).toBe(dialog);
    expect(dialog.contains(popup)).toBe(true);
    container.remove();
    dialog.remove();
  });
});
