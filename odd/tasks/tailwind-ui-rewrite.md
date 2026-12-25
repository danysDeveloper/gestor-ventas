# Feature: UI Tailwind — Angular 22 + Tailwind puro (sin PrimeNG ni Material)

**Status:** done — verificado (T1–T8) y limpieza autorizada ejecutada (`web/src/styles.scss` eliminado, `@angular/animations` desinstalado)
**Risk:** normal (solo capa de vista; lógica, Supabase, auth, rutas y esquema intactos)
**Rollback:** checkpoint local `cd3b59a` (migración PrimeNG completa y funcional); revertir con `git revert` o checkout del commit base

## Specs

S1. Dependencias y setup: el proyecto compila con Angular 22 + Tailwind CSS v4 (`@tailwindcss/postcss` vía `.postcssrc.json`) y SIN `primeng`, `@primeuix/themes`, `primeicons` (fuente), `@angular/material`, `@angular/cdk` en `package.json`. Iconos vía `@primeicons/angular` (componentes SVG standalone) como dependencia directa.
Acceptance: `npm ls` sin las 5 deps retiradas; grep en `web/src` sin `primeng|@angular/material|@angular/cdk`; `npx ng build --configuration development` OK.

S2. Look Avalon (referencia: https://avalon.primeng.dev/dashboard/e-commerce): canvas cálido claro, sidebar blanco flotante con esquinas derechas redondeadas, toolbar transparente con hairline, tablas/tarjetas blancas con borde fino radius 12px, controles compactos (~36px, radius 6px), primario coral oscuro con texto blanco, tipografía General Sans + Geist Mono para cifras. Contenido a ancho completo (sin brecha derecha en viewports anchos).
Acceptance: Puppeteer a 1920px y 1440px: tabla/contenido termina a ~24px del borde derecho en todas las páginas; sin overflow horizontal; screenshots visibles comparables al demo.

S3. Botones e iconos correctos: botones icono+texto con ancho completo (sin colapso a círculo), iconos verticalmente centrados en inputs (search, fecha, select), estados hover/focus/disabled visibles.
Acceptance: Puppeteer diag: botón "Nuevo pedido" width > 90px sin clase `p-button-icon-only`; centro del icono de búsqueda a ±1px del centro vertical del input.

S4. Componentes con elementos nativos: `<select>` nativo estilizado, `<input type="date">` nativo (es-ES dd/mm/aaaa, `max` para fechas no futuras), checkbox nativo, radios segmentados (tipo de comisión), modal `<dialog>` nativo (focus-trap, Esc, backdrop), drawer móvil propio, tooltip vía `title`/`aria-label`, spinner CSS. Toasts con servicio propio (`ToastService`) manteniendo mensajes, severidades y duraciones actuales.
Acceptance: `npx ng test --watch=false` verde con specs de dialogs migradas a `ModalRef`/`MODAL_DATA`; Puppeteer abre modal, interactúa y cierra con Esc.

S5. Reutilización (mandato explícito del usuario): cada patrón repetido vive en UN sitio — clases compartidas (`.btn*`, `.field`, `.input`, `.card`, `.chip*`, tabla, `.dialog-actions`, `.field-icon`) definidas una vez, y primitivas únicas (`ModalService`/`ModalRef`/`MODAL_DATA`/host, `ToastService`/host, `DateValueAccessor`). Las páginas consumen, no duplican.
Acceptance: grep: `.btn` definido 1 vez en estilos globales; un solo `ToastService` y un solo `ModalService` en `src/app/shared/ui/`; sin bloques CSS de botones/inputs/chips duplicados por componente.

S6. Lógica intacta: servicios, Supabase, auth, guards, rutas, validaciones, textos y duraciones de toasts preservados. Solo cambia la capa de vista y el plumbing de dialogs (DynamicDialogRef/Config → ModalRef/MODAL_DATA, misma forma de API).
Acceptance: diff no toca `core/` (salvo nada) ni lógica de features; 107+ tests en verde; mensajes/duraciones idénticos en grep.

S7. Build de producción dentro del presupuesto: `npx ng build` pasa el budget inicial (≤ 1.50 MB; hoy falla en 1.79 MB con PrimeNG). `angular.json` sin cambios.
Acceptance: build exitoso; si siguiera fallando, reportar como pendiente con números.

## Tasks

- [x] T1 -> S1: instalar `tailwindcss @tailwindcss/postcss postcss`; `.postcssrc.json`; `@import "tailwindcss"` + `@theme static` (tokens Coral/Avalon, necesarios porque varios tokens solo se consumen desde SCSS de componentes) + `@layer components` con clases compartidas en `src/styles.css`; instalar `@primeicons/angular` como dependencia directa.
- [x] T2 -> S5: primitivas compartidas en `src/app/shared/ui/`: `ModalService` + `ModalRef` + `MODAL_DATA` + `UiModalHost` (`<dialog>` + `ngComponentOutlet`), `ToastService` + `UiToasts` (aria-live), `DateValueAccessor` (Date ↔ yyyy-MM-dd) + specs enfocados.
- [x] T3 -> S2/S4: shell + login sin CDK (media queries + matchMedia; drawer propio; sidebar flotante; toolbar transparente; contenido a ancho completo).
- [x] T4 -> S2/S3/S4: páginas de listado (products, suppliers, channels, customers, orders, commissions, expenses, finance): tabla plana, búsqueda con icono, filtros select/date nativos, chips, botones compartidos, spinner CSS.
- [x] T5 -> S2: páginas de detalle (order-detail con flujo de estados, product-detail con galería).
- [x] T6 -> S4: 8 dialogs de formulario migrados a `ModalRef`/`MODAL_DATA` + controles nativos; specs actualizadas.
- [x] T7 -> S1: remover PrimeNG/Material/CDK/themes/primeicons-fuente de `package.json` y `app.config.ts` (license key fuera); limpiar `app.html`/`app.ts`.
- [x] T8 -> S6/S7: verificación completa: `ng test`, dev build, prod build, Puppeteer visual 1920/1440 + diag de layout, revisión final de diff.

## Log

L1. "La idea de estilos que yo quiero lograr es algo como esto de aca -- https://avalon.primeng.dev/dashboard/e-commerce" (con captura de brecha derecha, botones colapsados e iconos desalineados).

L2. "antes de que sigas, podriamos lograr esos estilos sin usar primeng ni material ? usando solo angular22 mas tailwindcss ?" — Decisión del usuario vía preguntas: **Tailwind puro** (sin PrimeNG ni Material), **checkpoint local** de la migración PrimeNG (commit `cd3b59a`, sin push), **selects/fecha nativos estilizados**.

L3. "Trata de reutilizar lo que se repite varias veces para que no hagas codigo redundante, entiendes ?" — mandato de reutilización; se plasma en S5.

L4. Ruta ODD Large. Inspección del demo Avalon (DOM real): canvas `bg-primary-50`, sidebar blanco radius `0 21px 21px 0`, tarjetas `bg-surface-0 border rounded-2xl` (radius 14px), controles 31px radius 6px, tipografía Archivo 14px, primary `#3b82f6` — se adapta a paleta Coral (primario coral oscuro, canvas cálido) conservando la estructura Avalon.

L5. Setup oficial Tailwind v4 + Angular verificado en tailwindcss.com (`.postcssrc.json` + `@import "tailwindcss"`); proyecto en Angular 22.3, Node 24, tests en Vitest 5 + jsdom.

L6. T7 ejecutado: `npm uninstall primeng @primeuix/themes primeicons @angular/material @angular/cdk` (9 paquetes); `npm ls` de las 5 vacío; `app.config.ts` sin `providePrimeNG` ni license key; grep en `web/src` sin imports de PrimeNG/Material/CDK. `@angular/animations` queda en `package.json` sin uso — su retirada requiere autorización (fuera de S1).

L7. Verificación final (T8): `npx ng test --watch=false` → 23 archivos / **120 tests passed**; `npx ng build` → **814.22 kB** inicial (antes ~1.79 MB con PrimeNG), presupuesto error 1.50 MB cumplido, solo warning de 500 kB. Puppeteer (`review-tailwind.mjs` en `AppData/Local/Temp/opencode/visual/`, exit 0, **ERRORS: 0**): 1920 y 1440 → `rightGap: 24`, sin overflow X, icono de búsqueda centrado (delta 0.00px, input 36px), botones "Nuevo" 89×36 y "Nuevo pedido" 137×36, `th.num-col`/`td.num-col` a la derecha; modal `<dialog>` centrado (360/360, 157/157 a 1440), `:modal` true, foco dentro, Esc cierra y limpia, backdrop aplicado; fila de ítems del pedido con controles 36px alineados y totales/comisión correctos ($8.72 sobre $24.90 al 35%); product dialog con selects/radios segmentados/checks/thumbs OK; crear cliente → toast "Cliente creado" `role=status`, `aria-live=polite`, abajo-derecha 24px, auto-cierre tras `life`; commissions selección OK; finance `input[type=date]` con `2026-12-01`/`2026-12-31` y max/min; móvil 390 sin overflow, drawer con 8 links `role=dialog`/`aria-modal`; login `/login` sheet 920px centrado, board oscuro con copy resuelto, errores de validación visibles (comportamiento preexistente de `cd3b59a`), móvil 390 sin overflow.

L8. Correcciones surgidas de la revisión: `@theme static` (Tailwind omitía tokens usados solo desde SCSS); `.table th.num-col { text-align: right }` (la especificidad de `.table th` ganaba); `dialog.ui-modal { margin: auto }` para el centrado nativo; dedup de estilos: `products.component.scss` solo `.thumb-cell` (`.thumb/.thumb-empty` en `src/styles.css`), `order-detail.component.scss` consume `.card` global y solo conserva padding/contenido, comentarios `styles.scss` → `src/styles.css`.

L9. Revisión de diff: sin secretos (`eyJpZCI6`/`license:` 0 matches), `web/src/app/core` sin cambios, sin imports prohibidos, `angular.json` solo cambia `styles` → `src/styles.css` (budgets intactos). `web/src/styles.scss` sigue en disco (tracked, sin referencias) a la espera de autorización explícita para borrarlo. Sin commit ni push.

L10. Usuario: "si, ambos" (autoriza borrar `web/src/styles.scss` y desinstalar `@angular/animations`) + reporte: "ahora mismo el sistema se ve roto o desajustado completamente y sin estilos ... esta muy lejos del avalon que teniamos pactado". Ruta ODD Light. **Causa raíz**: el dev server de `:4200` (su `npm start`, PID 20632) se había arrancado antes de la migración y seguía compilando el viejo `src/styles.scss` — servía 23 857 B con `/* src/styles.scss */`, sin `--color-canvas`, `.btn-primary`, `.table-scroll` ni `@layer`; el de `:4300` servía 23 545 B con el CSS nuevo. Al faltar todas las clases compartidas, la app se veía sin estilos. **Corrección**: se detuvieron los servidores obsoletos (4200 y 4300) y se levantó `npm start` fresco en `:4200`, que ya sirve `styles.css` con tokens, clases compartidas y capas Tailwind (23 545 B). Verificación Puppeteer contra `:4200`: exit 0, ERRORS 0, todos los DIAG 1920/1440 con `rightGap: 24`, sin overflow, modales centrados, toast y móvil OK; comparadas las capturas con la referencia real de Avalon (`avalon.primeng.dev/dashboard/e-commerce`). Limpieza ejecutada: `Remove-Item web/src/styles.scss` (git ve `D src/styles.scss`) y `npm uninstall @angular/animations` (`npm ls` vacío para las 6 deps); `npx ng test --watch=false` 120/120 y `npx ng build` 814.22 kB OK; CSS de producción 18.1 KB con tokens y clases; sin referencias a `styles.scss` en el repo.

L11. Ajuste del scrollbar del formulario de producto (ruta ODD Light): usuario pidió pegarlo a 2px del borde derecho del diálogo, con el color primario de los botones y lo más fino posible; tras probar 1px pidió 3px y luego 4px ("mejoro un poco ponlo a 4px que se va a ver mejor"). Implementado en `product-form-dialog.component.ts` (`.product-form`): base estándar `scrollbar-width: thin; scrollbar-color: var(--color-primary) transparent` para Firefox y, bajo `@supports selector(::-webkit-scrollbar)`, reset a `auto` + `::-webkit-scrollbar { width: 4px; height: 4px }` con thumb `var(--color-primary)` y `border-radius: 2px` (Chrome ignora `::-webkit-scrollbar` si las propiedades estándar no son `auto`; `thin` mide 10px). Geometría: `margin-right: calc(2px - var(--space-lg))` (−22px) y `padding-right: calc(var(--space-lg) - 6px)` (18px) → borde del form a 2px del borde interior del diálogo, contenido simétrico 24/24 con carril de 4px. `max-height: min(70vh, calc(88vh - 170px))` evita que el `<dialog>` (max-height 88vh) desarrolle su propio scrollbar y tapa el del form. Verificado con Puppeteer (`check-product-scrollbar.mjs`, Chrome 159 con scrollbars visibles, ERRORS 0): 1440×900, 1366×768, 1920×1030 y 390×844 con `formRightGapInner: 2`, `gutter: 4`, `sbWidth: 4px`, thumb `oklch(0.455 0.14 29)`, `contentLeftGapInner: 24`, `contentRightGapInner: 24`, `dialogScrolling: false`, sin overflow X y wheel funcional; 1920×1080 sin overflow (contenido 732px ≤ 70vh) → sin carril. Píxeles de `dbg-base.png`: columnas x=1033–1036 en `rgb(149,46,36)` (primario) dentro de un diálogo con borde interior en x=1039; `dbg-magenta8.png` confirma que los pseudo-estilos se aplican (carril pasa a 8px al forzar). `npx ng test --watch=false` → 23 archivos / **120 tests passed**; `npx ng build` → 814.88 kB inicial (mismo warning de budget de 500 kB; límite de error 1.50 MB cumplido). Sin commit ni push.
