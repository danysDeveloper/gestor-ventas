# Feature: Seguimiento

**Status:** En curso (2026-12-31)
**Route:** ODD Large (sección nueva en web + app móvil + migración aditiva de Supabase)
**Risk:** normal con nota crítica: `0007_follow_ups.sql` es una migración de esquema **aditiva** (tabla nueva, sin tocar datos existentes; rollback = `drop table public.follow_ups`). No se aplica a Supabase producción sin autorización explícita.
**Rollback:** no aplicar `0007_follow_ups.sql`; si ya se aplicó y se quiere deshacer: `drop table if exists public.follow_ups;` (solo con autorización; pierde los seguimientos).

## Specs

S1. Dominio puro `web/src/app/core/follow-up.ts` y `../gestor-ventas-mobile/src/app/core/models/follow-up.model.ts`:
- `FollowUpKind = 'postventa' | 'encargo'` (etiquetas «Postventa», «Encargo»).
- `FollowUpStatus = 'pendiente' | 'contactado' | 'resuelto'` (etiquetas «Pendiente», «Contactado», «Resuelto»).
- `FollowUp { id; customerId?; orderId?; customerName; phone?; kind; subject?; note?; status; nextContactDate? /* YYYY-MM-DD */; createdAt; updatedAt; deletedAt? }`.
- `FollowUpInput`: igual sin id/timestamps/deletedAt; `FollowUpRow` snake_case.
- `validateFollowUpInput`: nombre obligatorio; tipo y estado válidos; `nextContactDate` vacío o fecha real `YYYY-MM-DD`.
- `matchesFollowUpQuery`: busca en cliente, teléfono, qué compró/busca y nota; dígitos contra teléfono sin separadores.
- `sortFollowUps`: activos primero (pendiente, contactado, resuelto), luego próximo contacto ascendente (sin fecha al final) y luego creación descendente.
- `formatFollowUpDate`, `isOverdue(followUp, todayIso)` (activo con fecha anterior a hoy).
- `mapFollowUp` / `toFollowUpRow` (trim; vacío → null/undefined).
Aceptación: `web/src/app/core/follow-up.spec.ts` y `follow-up.model.test.ts` en verde.

S2. Migración `supabase/migrations/0007_follow_ups.sql`: tabla `public.follow_ups` con FK opcionales a `customers`/`orders` (`on delete set null`), checks de `kind`/`status`/nombre, trigger `set_updated_at`, índice de `deleted_at`, RLS `owner_all` para `authenticated`, grants DML a `authenticated`.

S3. Web `FollowUpService` (`features/follow-ups/follow-up.service.ts`): `list` (no eliminados, orden `created_at desc`), `get`, `create` (valida), `update` (valida, `updated_at`), `remove` (borrado lógico).
Aceptación: `follow-up.service.spec.ts`.

S4. Web sección `/follow-ups`, nav «Seguimiento» debajo de Finanzas (icono `calendar-clock`), título «Seguimiento — Gestor de Ventas».
- Lista con buscador, filtro por estado (Todos/Pendiente/Contactado/Resuelto), tabla (Cliente, Teléfono, Tipo, Qué compró / qué busca, Nota, Estado, Próximo contacto con aviso «Vencido», Acciones editar/eliminar), estados de carga/error/vacío.
- Diálogo de alta/edición con Cliente*, Teléfono, Tipo, Qué compró / qué busca, Nota, Estado, Próximo contacto.
- «Nuevo seguimiento» en la lista; botón «Seguimiento» en el detalle de pedido (precarga: cliente, teléfono, tipo Postventa, qué compró = nombres de productos, `orderId`/`customerId`) y acción por cliente en Clientes (precarga: cliente, teléfono, tipo Encargo, `customerId`).
Aceptación: specs de lista, diálogo, shell, ruta, pedido y clientes en verde.

S5. Móvil: modelo, réplica SQLite (`follow_ups`), sincronización (`SyncService.pull`), `FollowUpService` (copia local + Supabase), pantallas `FollowUps` (filtros + búsqueda + «+ Nuevo»), `FollowUpForm` (alta/edición), `FollowUpDetail` (cambio de estado, editar); acceso en «Más» debajo de Finanzas con título «Seguimiento». Crear desde pedido (botón «Seguimiento» en el detalle, precarga Postventa) y desde cliente (acción por fila en Clientes, precarga Encargo).
Aceptación: `npm run typecheck` y `npm test` en verde (incluye `follow-up.model.test.ts`, `follow-ups.test.ts`, `follow-up-detail.test.ts` y el pull de `follow_ups`).

S6. Aviso al crear un producto que coincide con encargos activos (web):
- `findMatchingEncargos(followUps, productName)`: solo `kind === 'encargo'`, `status !== 'resuelto'`, y al menos una palabra clave de `subject` (minúsculas, sin acentos, alfanuméricas) aparece como palabra del nombre del producto (ej. «Nano Loco AC» coincide con «Nano M5 internacional» por «Nano»).
- Al crear un producto (no al editar), tras guardarlo se consultan los seguimientos; si hay coincidencias se muestra un popup con los usuarios (cliente, teléfono, qué busca), botones «Cancelar» e «Ir a seguimiento». Si falla la carga no hay popup ni error extra.
- «Ir a seguimiento» navega a `/follow-ups?ids=<ids separados por coma>`; la lista muestra solo esos seguimientos con un aviso «Mostrando solo los encargos que coinciden con el producto.» y botón «Ver todos» que quita el filtro.
Aceptación: `follow-up.spec.ts`, `encargo-alert.spec.ts`, `products.component.spec.ts` y `follow-ups.component.spec.ts` en verde.

## Tasks

- [x] T1 -> S1: dominio web + tests
- [x] T2 -> S2: migración 0007 aplicada y verificada en Supabase producción (2026-12-31, autorización explícita del usuario)
- [x] T3 -> S3: servicio web + tests
- [x] T4 -> S4: UI web (lista, diálogo, ruta, nav, pedido, cliente) + tests
- [x] T5 -> S5: móvil (modelo, SQLite, sync, servicio, pantallas, accesos) + tests
- [x] T6: verificación (typecheck/build/tests) y cierre
- [x] T7 -> S6: aviso de encargos al crear producto + filtro por ids en Seguimiento + tests

## Log

L1. «ahora quiero poner una nueva seccion debajo de finanzas que se va a llamar seguimiento que va a ser para dar seguimiento a los clientes que realizaron una compra (osea despues de la compra contactarlo y verificar que todo fue bien) o para los clientes que estan buscando algo y me piden que los contacte cuando lo tenga».
L2. Decisiones con el usuario (2026-12-31): web y app móvil; botón «Nuevo seguimiento» y también desde pedido/cliente; datos: cliente, teléfono, tipo (postventa/encargo), qué busca o qué compró, nota, estado y fecha de próximo contacto; estados Pendiente / Contactado / Resuelto.
L3. Supuestos: borrado lógico con confirmación (web y móvil); desde pedido se precarga Postventa y desde cliente Encargo (ambos editables); teléfono, qué compró/busca, nota y próximo contacto opcionales; alta/edición móvil necesita red (como el resto de altas de la app); migración 0007 sin aplicar hasta autorización.
L4. Evidencia web (2026-12-31): `ng test --watch=false` sobre `follow-up.spec.ts`, `features/follow-ups/*.spec.ts`, `order-detail.component.spec.ts`, `customers.component.spec.ts`, `shell.component.spec.ts` y `app.routes.spec.ts` → 8 archivos / 42 tests PASS. No se ejecutó `ng build` (timeout conocido a fonts.googleapis.com en este entorno).
L5. Evidencia móvil (2026-12-31): `npm run typecheck` OK; `npm test` → 41 archivos / 188 tests PASS (incluye `follow-up.model.test.ts`, `follow-ups.test.ts`, `follow-up-detail.test.ts`, `sync.service.test.ts` y `app.test.ts` con «Más abre Seguimiento»).
L6. Pendiente: revisión visual del usuario en navegador/teléfono, y commit/push/deploy (requieren autorización).
L7. G1 autorizado por el usuario (2026-12-31): `0007_follow_ups.sql` aplicada en Supabase producción (`lzcmbhuoyahztdzmorja`) vía Management API (sin imprimir secretos). Verificado: tabla `follow_ups` con 13 columnas, PK, FK `customer_id`/`order_id` (`on delete set null`), checks de nombre/`kind`/`status`, RLS activa con policy `owner_all` solo `authenticated`, grants DML solo `authenticated` (`anon` sin DML), índices `follow_ups_pkey`, `follow_ups_deleted_idx`, `follow_ups_next_contact_idx`, `follow_ups_created_at_idx`, trigger `follow_ups_updated_at`, y `NOTIFY pgrst, 'reload schema'`. Motivo: al crear un seguimiento desde la web, PostgREST devolvía error porque la tabla no existía.
L8b. Notificación de seguimientos en la campana web (ODD Light, 2026-12-31): primer tipo de notificación; la campana muestra los seguimientos activos (no «Resuelto») con próximo contacto hoy o vencido, con contador en el icono, cliente, tipo/qué compró o busca, etiqueta «Hoy» o «Vencido · DD/MM/YYYY» y clic que lleva a `/follow-ups`. Dominio puro `core/notification.ts` (`buildFollowUpNotifications`) y `NotificationService.listDue(todayIso)`; la campana recarga al iniciar, al abrirse y al enfocar la ventana; si falla la carga queda vacía sin romper la barra. No incluye notificaciones del sistema/push ni la app móvil. Evidencia: `ng test --watch=false` sobre `notification.spec.ts`, `notification.service.spec.ts` y `shell.component.spec.ts`.

L9. Aviso de encargos al crear un producto (web, ODD Large, 2026-12-31): al crear un producto se buscan encargos activos (`kind='encargo'`, estado ≠ Resuelto) cuyas palabras clave de «qué busca» estén todas en el nombre del producto; si hay, popup con los usuarios y botones «Cancelar» / «Ir a seguimiento». «Ir a seguimiento» abre `/follow-ups?ids=...` con la lista filtrada a esos seguimientos y un aviso con «Ver todos». Archivos: `core/follow-up.ts` (+spec), `features/follow-ups/encargo-alert.ts` (+spec), `products.component.ts` (+spec), `follow-ups.component.ts/.html/.scss` (+spec). Evidencia: `ng test --watch=false` sobre `core/follow-up.spec.ts`, `features/follow-ups/*.spec.ts` y `features/products/products.component.spec.ts` → 6 archivos / 57 tests PASS. Solo web; no revisado en navegador.

L8. Cambio de estado en línea en la tabla de Seguimiento (web), igual que en Productos (ODD Light, 2026-12-31): `FollowUpService.updateStatus` (solo `status` y `updated_at`, filtrado por `id` y `deleted_at null`); en la tabla el chip pasa a `<select class="chip status-select">` con `follow-status-<estado>`, etiqueta accesible «Cambiar estado de <cliente>», deshabilitado mientras guarda, actualización optimista de la fila y restauración del valor + toast de error si falla. Evidencia: `ng test --watch=false --include="src/app/features/follow-ups/*.spec.ts"` → 3 archivos / 22 tests PASS. No revisado visualmente en navegador.
