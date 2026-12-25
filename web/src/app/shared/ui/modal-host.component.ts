import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { Times } from '@primeicons/angular/times';
import { ModalService } from './modal';

/**
 * Host único del modal nativo `<dialog>`: focus-trap, cierre con Esc y fondo
 * con `::backdrop` vienen del propio elemento. Vive en `app.html`; los
 * diálogos se abren con `ModalService` y aquí se renderizan.
 */
@Component({
  selector: 'ui-modal-host',
  imports: [NgComponentOutlet, Times],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      #dialogEl
      class="ui-modal"
      [style.width]="state()?.width ?? '480px'"
      (close)="onDialogClosed()"
      (click)="onBackdropClick($event, dialogEl)"
    >
      @if (state(); as s) {
        <header class="ui-modal-header">
          <h2 id="ui-modal-title">{{ s.header }}</h2>
          <button
            type="button"
            class="btn btn-text btn-icon"
            (click)="s.ref.close()"
            aria-label="Cerrar"
          >
            <svg data-p-icon="times" aria-hidden="true"></svg>
          </button>
        </header>
        <div class="ui-modal-body">
          <ng-container [ngComponentOutlet]="s.component" [ngComponentOutletInjector]="s.injector" />
        </div>
      }
    </dialog>
  `,
  styles: `
    dialog.ui-modal {
      /* margin auto = centrado nativo del <dialog> modal en la capa superior */
      margin: auto;
      padding: 0;
      border: 1px solid var(--color-rule);
      border-radius: var(--radius-dialog);
      background: var(--color-cotton);
      color: var(--color-ink);
      box-shadow: var(--shadow-dialog);
      max-width: 92vw;
      max-height: 88vh;
      overflow-y: auto;
    }

    dialog.ui-modal::backdrop {
      background: oklch(20% 0.01 35 / 0.45);
    }

    .ui-modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-sm);
      padding: var(--space-lg) var(--space-lg) var(--space-sm);
      border-bottom: 1px solid var(--color-rule);
    }

    .ui-modal-header h2 {
      margin: 0;
      font-size: var(--text-lg);
      letter-spacing: -0.01em;
    }

    .ui-modal-body {
      padding: var(--space-sm) var(--space-lg) var(--space-lg);
    }
  `,
})
export class UiModalHostComponent {
  private readonly modalService = inject(ModalService);
  protected readonly state = this.modalService.state;

  private readonly dialogEl = viewChild<ElementRef<HTMLDialogElement>>('dialogEl');

  constructor() {
    effect(() => {
      const current = this.state();
      const dlg = this.dialogEl()?.nativeElement;
      if (!dlg) return;
      if (current && !dlg.open) {
        dlg.showModal();
      } else if (!current && dlg.open) {
        dlg.close();
      }
    });
  }

  /** El navegador cerró el dialog (Esc): sincroniza el estado sin resultado. */
  protected onDialogClosed(): void {
    this.modalService.dismiss();
  }

  /** Clic en el fondo: el target del evento es el propio `<dialog>`. */
  protected onBackdropClick(event: MouseEvent, dialog: HTMLDialogElement): void {
    if (event.target === dialog) this.modalService.dismiss();
  }
}
