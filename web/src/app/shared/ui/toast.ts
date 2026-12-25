import { Injectable, signal } from '@angular/core';

export interface ToastMessage {
  id: number;
  severity: 'success' | 'error';
  summary: string;
  life: number;
}

export interface ToastInput {
  severity: ToastMessage['severity'];
  summary: string;
  life?: number;
}

/**
 * Toasts de la app (reemplaza a `MessageService` de PrimeNG con la misma forma
 * de uso): `toast.add({ severity: 'success', summary: '…', life: 3000 })`.
 * El host `<ui-toasts>` los renderiza y les pone la región aria-live.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly _messages = signal<ToastMessage[]>([]);
  private seq = 0;

  /** Avisos visibles (para el host). */
  readonly messages = this._messages.asReadonly();

  add(message: ToastInput): void {
    const id = ++this.seq;
    const life = message.life ?? 3000;
    this._messages.update((list) => [...list, { id, ...message, life }]);
    setTimeout(() => this.dismiss(id), life);
  }

  dismiss(id: number): void {
    this._messages.update((list) => list.filter((m) => m.id !== id));
  }
}
