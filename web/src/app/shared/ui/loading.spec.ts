import { describe, it, expect } from 'vitest';
import { LoadingService } from './loading';

describe('LoadingService', () => {
  it('activa el overlay con show y lo oculta con hide', () => {
    const service = new LoadingService();
    expect(service.active()).toBe(false);
    service.show();
    expect(service.active()).toBe(true);
    service.hide();
    expect(service.active()).toBe(false);
  });

  it('mantiene el overlay activo con operaciones solapadas', () => {
    const service = new LoadingService();
    service.show();
    service.show();
    service.hide();
    expect(service.active()).toBe(true);
    service.hide();
    expect(service.active()).toBe(false);
  });

  it('run muestra el overlay, devuelve el resultado y lo oculta al terminar', async () => {
    const service = new LoadingService();
    const result = await service.run(async () => {
      expect(service.active()).toBe(true);
      return 42;
    });
    expect(result).toBe(42);
    expect(service.active()).toBe(false);
  });

  it('run oculta el overlay aunque la operación falle', async () => {
    const service = new LoadingService();
    await expect(service.run(async () => Promise.reject(new Error('fallo')))).rejects.toThrow('fallo');
    expect(service.active()).toBe(false);
  });
});
