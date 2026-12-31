import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LoadingService } from './loading';

/** Overlay global de carga: se pinta mientras se guarda un alta o edición. */
@Component({
  selector: 'ui-global-loading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading.active()) {
      <div class="global-loading">
        <div class="global-loading-card" role="status" aria-live="polite">
          <span class="spinner" aria-hidden="true"></span>
          <span class="global-loading-text">Guardando…</span>
        </div>
      </div>
    }
  `,
  styles: `
    .global-loading {
      position: fixed;
      inset: 0;
      z-index: 900;
      display: flex;
      align-items: center;
      justify-content: center;
      background: oklch(20% 0.01 35 / 0.35);
      animation: global-loading-in 160ms ease-out;
    }

    .global-loading-card {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
      padding: var(--space-sm) var(--space-lg);
      border: 1px solid var(--color-rule);
      border-radius: var(--radius-card);
      background: var(--color-cotton);
      color: var(--color-ink);
      box-shadow: var(--shadow-dialog);
      font-size: var(--text-sm);
      font-weight: 500;
    }

    @keyframes global-loading-in {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
  `,
})
export class GlobalLoadingComponent {
  protected readonly loading = inject(LoadingService);
}
