# Plan: migración de UI de Angular Material a PrimeNG

Ruta ODD: **ODD Large** (migración de librería de UI en toda la app; sin cambios de lógica de negocio, auth, Supabase ni esquema).

## Objetivo

Sustituir Angular Material por PrimeNG en toda la interfaz de `web/`, manteniendo la
funcionalidad y los tokens visuales Coral existentes.

## Decisiones

- PrimeNG `22.1.6`, tema `Aura` con preset propio: `primary` noir y `surface` slate,
  `ripple: true`.
- Iconos con `@primeicons/angular` (componentes SVG standalone por icono).
- Diálogos con `PrimeNG DynamicDialog` (`DialogService` + `DynamicDialogRef`/`DynamicDialogConfig`).
- Notificaciones con `p-toast` + `MessageService`.
- Tablas con `p-table` y templates por referencia (`#header`, `#body`, `#emptymessage`).
- Formularios con `p-select`, `p-datepicker`, `p-checkbox`, `p-selectbutton`/`p-togglebutton`,
  `p-iconfield`/`p-inputicon`, `pInputText`.
- Se conservan tokens y utilidades CSS de `styles.scss`, sustituyendo overrides `--mat-*`/`.mat-*`
  por overrides PrimeNG (`.p-*`, `--p-*`).

## Pasos

1. `app.config.ts`: `providePrimeNG` con preset Aura (noir + slate) y ripple; quitar adapter de Material.
2. `styles.scss`: eliminar `@use '@angular/material'`, `mat.theme`, `--mat-*` y `.mat-*`; añadir
   overrides PrimeNG para botones, campos, tablas, tags, diálogos, toasts y spinners.
3. `index.html`: quitar Material Icons; `app.html`/`app.ts`: añadir `<p-toast />`.
4. Migrar `shell` y `login`.
5. Migrar features CRUD (`customers`, `suppliers`, `catalog/channels`, `expenses`) y sus diálogos.
6. Migrar `finance`, `commissions`, `orders`/`order-detail`, `products`/`product-detail` y diálogos.
7. Actualizar specs que mockean Material (`DynamicDialogRef`/`DynamicDialogConfig`, `MessageService`,
   quitar `provideNativeDateAdapter`).
8. Verificar: `npx ng build`, `npx ng test --watch=false`, revisión visual con Puppeteer (mock Supabase).
9. Revisión final del diff (sin Material, sin secretos, sin cambios de lógica).

## Fuera de alcance

- No borrar archivos ni dependencias (`@angular/material`, `@angular/cdk`, `.hallmark/`) sin autorización.
- No commit, push ni deploy.
