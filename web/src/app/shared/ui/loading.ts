import { Injectable, signal } from '@angular/core';

/**
 * Estado global de guardado: muestra el overlay de carga mientras haya al
 * menos una operación activa. Usa un contador para admitir operaciones
 * solapadas.
 */
@Injectable({ providedIn: 'root' })
export class LoadingService {
  private count = 0;
  readonly active = signal(false);

  show(): void {
    this.count++;
    this.active.set(true);
  }

  hide(): void {
    this.count = Math.max(0, this.count - 1);
    this.active.set(this.count > 0);
  }

  /** Ejecuta `fn` mostrando el overlay y lo oculta al terminar o fallar. */
  async run<T>(fn: () => Promise<T>): Promise<T> {
    this.show();
    try {
      return await fn();
    } finally {
      this.hide();
    }
  }
}
