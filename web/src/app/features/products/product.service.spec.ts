import { afterEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '../../core/supabase.client';
import { ProductService } from './product.service';

describe('ProductService.imageBlob', () => {
  afterEach(() => vi.restoreAllMocks());

  it('descarga el archivo desde el bucket product-images', async () => {
    const blob = new Blob(['x'], { type: 'image/png' });
    const download = vi.fn().mockResolvedValue({ data: blob, error: null });
    const fromSpy = vi.spyOn(supabase.storage, 'from').mockReturnValue({ download } as never);
    const service = new ProductService();

    await expect(service.imageBlob('p1/a.png')).resolves.toBe(blob);
    expect(fromSpy).toHaveBeenCalledWith('product-images');
    expect(download).toHaveBeenCalledWith('p1/a.png');
  });

  it('lanza si storage devuelve error', async () => {
    const error = new Error('no encontrado');
    vi.spyOn(supabase.storage, 'from').mockReturnValue({
      download: vi.fn().mockResolvedValue({ data: null, error }),
    } as never);
    const service = new ProductService();

    await expect(service.imageBlob('p1/a.png')).rejects.toBe(error);
  });

  it('lanza si storage no devuelve datos', async () => {
    vi.spyOn(supabase.storage, 'from').mockReturnValue({
      download: vi.fn().mockResolvedValue({ data: null, error: null }),
    } as never);
    const service = new ProductService();

    await expect(service.imageBlob('p1/a.png')).rejects.toThrow('No se pudo descargar la imagen');
  });
});

describe('ProductService.updateStatus', () => {
  afterEach(() => vi.restoreAllMocks());

  const mockUpdate = (result: { error: unknown } = { error: null }) => {
    const is = vi.fn().mockResolvedValue(result);
    const eq = vi.fn().mockReturnValue({ is });
    const update = vi.fn().mockReturnValue({ eq });
    const fromSpy = vi.spyOn(supabase, 'from').mockReturnValue({ update } as never);
    return { fromSpy, update, eq, is };
  };

  it('actualiza solo status y updated_at del producto activo', async () => {
    const { fromSpy, update, eq, is } = mockUpdate();
    const service = new ProductService();

    await service.updateStatus('p1', 'paused');

    expect(fromSpy).toHaveBeenCalledWith('products');
    expect(update).toHaveBeenCalledWith({
      status: 'paused',
      updated_at: expect.any(String),
    });
    expect(eq).toHaveBeenCalledWith('id', 'p1');
    expect(is).toHaveBeenCalledWith('deleted_at', null);
  });

  it('lanza si la actualización devuelve error', async () => {
    const error = new Error('sin permiso');
    mockUpdate({ error });
    const service = new ProductService();

    await expect(service.updateStatus('p1', 'published')).rejects.toBe(error);
  });
});
