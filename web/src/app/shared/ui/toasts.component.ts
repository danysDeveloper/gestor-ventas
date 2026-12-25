import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CheckCircle } from '@primeicons/angular/check-circle';
import { ExclamationCircle } from '@primeicons/angular/exclamation-circle';
import { Times } from '@primeicons/angular/times';
import { ToastService } from './toast';

/** Host único de toasts (vive en app.html). Región aria-live; errores con role="alert". */
@Component({
  selector: 'ui-toasts',
  imports: [CheckCircle, ExclamationCircle, Times],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ui-toasts" aria-live="polite">
      @for (m of messages(); track m.id) {
        <div
          class="ui-toast"
          [class.ui-toast-error]="m.severity === 'error'"
          [attr.role]="m.severity === 'error' ? 'alert' : 'status'"
        >
          @if (m.severity === 'error') {
            <svg data-p-icon="exclamation-circle" aria-hidden="true"></svg>
          } @else {
            <svg data-p-icon="check-circle" aria-hidden="true"></svg>
          }
          <p class="ui-toast-summary">{{ m.summary }}</p>
          <button
            type="button"
            class="ui-toast-close"
            (click)="dismiss(m.id)"
            aria-label="Cerrar aviso"
          >
            <svg data-p-icon="times" aria-hidden="true"></svg>
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .ui-toasts {
      position: fixed;
      bottom: var(--space-lg);
      right: var(--space-lg);
      z-index: var(--z-toast);
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      max-width: min(360px, calc(100vw - 32px));
    }

    .ui-toast {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      padding: var(--space-sm) var(--space-md);
      border: 1px solid var(--color-rule);
      border-radius: var(--radius-card);
      background: var(--color-cotton);
      color: var(--color-ink);
      box-shadow: var(--shadow-dialog);
    }

    .ui-toast > svg {
      width: 18px;
      height: 18px;
      flex: 0 0 auto;
      color: var(--color-accent-2);
    }

    .ui-toast-error > svg {
      color: var(--color-error);
    }

    .ui-toast-summary {
      margin: 0;
      font-size: var(--text-sm);
      font-weight: 500;
    }

    .ui-toast-close {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-left: auto;
      padding: 2px;
      border: 0;
      background: transparent;
      color: var(--color-muted);
      cursor: pointer;
    }

    .ui-toast-close svg {
      width: 14px;
      height: 14px;
    }

    .ui-toast-close:hover {
      color: var(--color-ink);
    }
  `,
})
export class UiToastsComponent {
  private readonly toastService = inject(ToastService);
  protected readonly messages = this.toastService.messages;

  protected dismiss(id: number): void {
    this.toastService.dismiss(id);
  }
}
