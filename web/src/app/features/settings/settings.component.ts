import { Component } from '@angular/core';

/** Sección de configuración (contenido pendiente de definir). */
@Component({
  selector: 'app-settings',
  template: `
    <div class="page-header">
      <h1>Configuración</h1>
    </div>
    <p class="settings-empty">Aquí irán los ajustes.</p>
  `,
  styles: `
    .settings-empty {
      color: var(--color-muted);
      font-size: var(--text-sm);
    }
  `,
})
export class SettingsComponent {}
