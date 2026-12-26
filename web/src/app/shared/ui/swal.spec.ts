import { describe, it, expect, vi, beforeEach } from 'vitest';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

import { confirmAction, showToast } from './swal';

describe('swal helpers (confirmAction / showToast)', () => {
  beforeEach(() => {
    fireMock.mockReset();
  });

  it('confirmAction devuelve true solo si el usuario confirma', async () => {
    fireMock.mockResolvedValue({ isConfirmed: true });
    await expect(confirmAction({ title: '¿Eliminar?' })).resolves.toBe(true);

    fireMock.mockResolvedValue({ isConfirmed: false });
    await expect(confirmAction({ title: '¿Eliminar?' })).resolves.toBe(false);
  });

  it('showToast lanza un toast de éxito con la duración indicada', () => {
    showToast('success', 'Proveedor creado', 3000);
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        toast: true,
        icon: 'success',
        title: 'Proveedor creado',
        timer: 3000,
      }),
    );
  });

  it('showToast usa 3000 ms por defecto', () => {
    showToast('error', 'No se pudo guardar');
    expect(fireMock).toHaveBeenCalledWith(
      expect.objectContaining({
        toast: true,
        icon: 'error',
        title: 'No se pudo guardar',
        timer: 3000,
      }),
    );
  });
});
