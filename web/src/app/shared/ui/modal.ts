import { Injectable, InjectionToken, Injector, Type, inject, signal } from '@angular/core';
import { Subject } from 'rxjs';

/** Datos que el emisor pasa al componente de diálogo (equivalente a `DynamicDialogConfig.data`). */
export const MODAL_DATA = new InjectionToken<unknown>('MODAL_DATA');

export interface ModalConfig<TData> {
  data?: TData;
  header?: string;
  width?: string;
}

interface ModalState {
  component: Type<unknown>;
  header: string;
  width: string | undefined;
  injector: Injector;
  /** Tipo borrado (estado interno del servicio); el host solo usa close(). */
  ref: ModalRef<any>;
}

/**
 * Referencia del diálogo abierto (misma forma que `DynamicDialogRef`):
 * el diálogo invoca `close(result)`; el emisor escucha `onClose` para recibir
 * el resultado, o `undefined` si se cancela (Esc o clic en el fondo).
 */
export class ModalRef<TResult = unknown> {
  private readonly onCloseSubject = new Subject<TResult | undefined>();
  private settled = false;

  readonly onClose = this.onCloseSubject.asObservable();

  constructor(private readonly closeHandler: () => void) {}

  close(result?: TResult): void {
    if (this.settled) return;
    this.settled = true;
    this.closeHandler();
    this.onCloseSubject.next(result);
    this.onCloseSubject.complete();
  }

  /** Cierre sin resultado (Esc o clic en el fondo). Solo lo invoca el ModalService. */
  _dismiss(): void {
    this.close(undefined);
  }
}

/**
 * Abre componentes dentro del `<dialog>` nativo del host `<ui-modal-host>`.
 * Único punto de creación de modales de la app.
 */
@Injectable({ providedIn: 'root' })
export class ModalService {
  private readonly injector = inject(Injector);
  private readonly _state = signal<ModalState | null>(null);

  /** Estado del diálogo abierto; null si no hay ninguno. El host lo renderiza. */
  readonly state = this._state.asReadonly();

  open<TData, TResult = unknown>(
    component: Type<unknown>,
    config: ModalConfig<TData> = {},
  ): ModalRef<TResult> {
    this._state.set(null); // reemplaza un diálogo abierto, si existiera
    const ref = new ModalRef<TResult>(() => this._state.set(null));
    const childInjector = Injector.create({
      parent: this.injector,
      providers: [
        { provide: MODAL_DATA, useValue: config.data },
        { provide: ModalRef, useValue: ref },
      ],
    });
    this._state.set({
      component,
      header: config.header ?? '',
      width: config.width,
      injector: childInjector,
      ref,
    });
    return ref;
  }

  /** Cierra el diálogo actual sin resultado (Esc o clic en el fondo). */
  dismiss(): void {
    this._state()?.ref._dismiss();
  }
}
