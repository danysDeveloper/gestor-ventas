# Feature: Reportes y estadísticas (web)

**Status:** En ejecución (2026-12-27). Rama `fase-6-reportes` desde `main`.
**Route:** ODD Large (varios módulos, una pantalla nueva y una librería nueva; riesgo normal: solo lectura de datos, sin migraciones ni cambios de esquema).
**Risk:** bajo — la pantalla solo lee Supabase con el cliente autenticado existente. No escribe datos, no cambia RLS ni esquemas. Un error de consulta solo afecta a esta pantalla.
**Rollback:** borrar la rama `fase-6-reportes` (o revertir el commit) y `npm uninstall ng2-charts chart.js`. No hay cambios de base de datos.

## Specs

### S1. Librería de gráficos
- Dependencias: `ng2-charts` 12 y `chart.js` 4 (licencia MIT, con versiones publicadas en 2026).
- Registrar solo lo usado: `BarController`, `DoughnutController`, `CategoryScale`, `LinearScale`, `BarElement`, `ArcElement`, `Tooltip`, `Legend`.
- Los gráficos son `<canvas>` reales; no se renderizan en tests unitarios (jsdom no tiene canvas). La lógica se prueba en funciones puras.

### S2. Dominio puro de reportes (`web/src/app/core/reports.ts`)
- `ReportOrder { id; status; total; createdAt }`, `ReportWholesaleOrder { id; status; currency; total; createdAt }`, `ReportReservation { id; status; currency; total; createdAt }`, `ReportCommission` = `CommissionEntry`.
- `buildReport(input): ReportData` con:
  - `sales.USD` y `sales.CUP`, cada uno `{ retail; wholesaleNormal; import; total }`. Los pedidos normales son USD (la tabla `orders` no tiene moneda). Las ventas mayoristas normales y las reservas de importación usan su propia moneda; nunca se convierten.
  - Se excluyen de los montos: pedidos `cancelled`/`returned`, ventas `cancelled`/`returned`, reservas `cancelled`. Los conteos por estado incluyen todo.
  - `counts`: `{ retailOrders; wholesaleOrders; importReservations; scamReports }`.
  - `byDay`: un punto por día del rango con `date` `'YYYY-MM-DD'`, `usd` (pedidos + mayoristas + importación en USD) y `cup`.
  - `commissions.USD`/`CUP`: `{ settled; pending; bySource: { order; wholesale; import } }`. `settled` = estado `settled` con `settled_at` en el rango; `pending` = estado `pending` con `created_at` en el rango; `bySource` suma lo cobrado por origen. Se descartan las comisiones de negocios cancelados/devueltos (`isCommissionExcluded`).
  - `scams`: reportes con `reported_at` dentro del rango, ordenados por fecha desc, y `scamReports` = su cantidad.
  - Rangos inclusivos `[startOfDay(from), endOfDay(to)]` para timestamps y `'YYYY-MM-DD'` para `reported_at` (reutiliza `startOfDay`, `endOfDay`, `currentMonthRange`, `toIsoRange`, `toExpenseDateRange` de `core/finance.ts`).
  - `byDay` nunca supera 400 puntos: si el rango es mayor, se agrupa por mes (`'YYYY-MM'`).
  - Valores redondeados a 2 decimales con `roundMoney`.
- Aceptación: tests de `reports.spec.ts` con bordes de rango, monedas separadas, exclusiones por estado y agrupación por día/mes.

### S3. Servicio de reportes (`web/src/app/features/reports/reports.service.ts`)
- `report(from: Date, to: Date): Promise<ReportData>`.
- Consulta en paralelo: `orders` (`id, status, total, created_at`), `wholesale_orders` (`id, status, currency, total, created_at`) e `import_reservations` (`id, status, currency, total, created_at`) con `gte('created_at', fromIso)` y `lte('created_at', toIso)`; errores de Supabase se propagan.
- Comisiones: `CommissionService.list()` (ya excluye negocios cancelados) filtradas en la función pura por `settled_at`/`created_at`.
- Reportes de estafa: `ScammerService.list()` (excluye borrados) filtrados en la función pura por `reported_at`.
- Aceptación: `reports.service.spec.ts` con Supabase mockeado: consulta las 3 tablas con el rango ISO correcto, mapea los campos y devuelve un `ReportData` coherente.

### S4. Pantalla «Reportes» (`web/src/app/features/reports/`)
- Ruta `reports` dentro del shell autenticado, `title: 'Reportes — Gestor de Ventas'`; entrada en el nav lateral entre «Comisiones» y «Finanzas», icono `chart-bar`.
- Filtro «Desde» / «Hasta» (mes actual por defecto) con `DateValueAccessorDirective`; si `from > to` muestra error y no consulta.
- Tarjetas por moneda (USD y CUP): ventas totales, minorista, mayorista normal, importación.
- Tarjetas de comisiones por moneda: cobradas y pendientes.
- Tarjetas de conteo: pedidos, ventas mayoristas, reservas de importación, reportes de estafa.
- Gráficos con `ng2-charts`:
  1. Barras «Ventas por día» (USD y CUP).
  2. Dona «Pedidos y ventas por tipo» (cantidades).
  3. Barras «Mayorista por moneda» (normal e importación en USD y CUP).
- Tabla «Reportes de estafa del período»: nombre, teléfonos, reportado por y fecha; texto vacío si no hay.
- Estados de carga, error y sin datos. Colores desde los tokens del proyecto (CSS variables leídas en el componente o valores del tema Coral).

### S5. Integración y verificación
- Specs de shell y rutas actualizados (entrada `reports` con icono).
- `npx ng test --watch=false` y `npx ng build` en verde.
- README con la sección y el contador de tests.

## Tasks

- [x] R1 -> S1: rama, dependencias y registro de Chart.js
- [x] R2 -> S2: dominio puro de reportes + tests
- [x] R3 -> S3: servicio de reportes + tests
- [x] R4 -> S4: pantalla, ruta y nav
- [x] R5 -> S5: tests, build y README

## Log

- L1 (2026-12-27, textual): «Ve haciendo reportes y estadísticas en la web, crea una rama nueva para eso»; alcance elegido por el usuario: «Resumen General de Ventas del periodo, comisiones ganadas un USD y CUP cuánta Minorista y Mayorista de las Mayoristas cuál es importación o normal, reportes de estafa»; datos «De Supabase, calculado al abrir la pantalla»; rama `fase-6-reportes`; y «Revisa tú mismo el modelo de datos en Supabase... en vez de preguntármelo».
- L2: modelo revisado en `supabase/migrations/0001..0005`: `orders` sin moneda (todo USD); `wholesale_orders` y `import_reservations` con `currency`; `wholesale_order_items` solo acepta ofertas `normal`; las reservas de importación son la vía de las ofertas `import`; `commissions` con `source` (`order`/`wholesale`/`import`) y `currency`; `scammers` no tiene monto (solo fecha, nombre, teléfonos y quién reporta).
- L3: `ng2-charts` 12.0.0 + `chart.js` 4.6.4 instalados (MIT). No se usan datos de prueba: la pantalla lee la base real al abrirse.
- L4 (evidencia, 2026-12-27): `npx ng test --watch=false` → 49 archivos / 361 tests PASS (13 nuevos: 10 de `reports.spec.ts` y 3 de `reports.service.spec.ts`; +1 en `shell.component.spec.ts`). `npx ng build` → exit 0, `main` 1.23 MB (272.60 kB de transferencia), `styles` 18.73 kB, inicial 1.24 MB; solo el aviso de presupuesto de 500 kB. Los gráficos no se renderizan en tests (jsdom sin canvas) y **la pantalla no se revisó visualmente** en el navegador: requiere sesión iniciada en Supabase.
- L5 (evidencia, 2026-12-28): suite completa 49 archivos / 363 tests PASS; README corregido de 361 a 363 tests. `npx ng build` → exit 0, `main-RXRBP3XM.js` 1.23 MB (272.76 kB de transferencia), `styles-TOBGKYWM.css` 18.73 kB (4.43 kB), inicial 1.25 MB (277.19 kB); solo el aviso de presupuesto de 500 kB. Desplegado en Cloudflare Pages (proyecto `gestorventas`, rama `main`) con Wrangler. La pantalla sigue pendiente de revisión visual con sesión iniciada.
