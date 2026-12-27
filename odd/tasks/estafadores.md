# Feature: Estafadores

**Status:** Aprobado por el usuario (2026-12-26) en modo de ejecución nativo. Ejecutado (E1–E6; ver ledger). `0005_scammers.sql` aplicada y verificada en Supabase producción (Gate G1, 2026-12-27); sin commit/push/deploy (Gate G2 pendiente de autorización explícita).
**Route:** SDD Critical (migración de esquema en Supabase producción + cambios en producción; datos personales de terceros).
**Risk:** alto — se almacenan nombres, teléfonos y direcciones de personas reportadas (datos personales), la comprobación se ejecuta en el punto de venta (no debe romper ni bloquear el registro de ventas) y se inyecta HTML en SweetAlert2 (riesgo de XSS si no se escapa).
**Rollback:**
- App: redeploy del build anterior en Cloudflare Pages.
- BD: `0005_scammers.sql` es aditiva (una tabla nueva `scammers` + índices + RLS + grants, y la columna `orders.customer_phone`). El down destructivo (solo con autorización explícita del usuario; pierde todos los reportes y los teléfonos guardados en pedidos) está al final de la sección «Modelo de datos».
- No aplicar la migración ni desplegar sin autorización explícita del usuario (Gates G1/G2).

**Dependencia y orden de ejecución:** E5 modifica los formularios de venta mayorista y de reserva de importación que crean las tareas T11 y T12 de `odd/tasks/productos-mayoristas.md`. Orden recomendado: T1–T12 de `productos-mayoristas.md` → E1–E6 de este documento → T13 de `productos-mayoristas.md` (verificación final, README y gates G1/G2). E1–E4 pueden desarrollarse antes de T11/T12 si se respeta el orden secuencial de commits.

## Contexto

Los proveedores reportan personas que los han estafado (con nombre/alias, uno o varios teléfonos, dirección, detalles, quién lo reportó y fecha). El dueño necesita una sección privada para llevar esa lista y que, al registrar cualquier venta (pedido normal, venta mayorista o reserva de importación), el sistema compruebe el teléfono del cliente contra la lista y muestre una alerta si coincide. La alerta **avisa** y deja **continuar o cancelar**; no bloquea la venta.

## Decisiones tomadas (con el usuario)

- **Sección privada «Estafadores»** dentro del shell autenticado (`authGuard`), con ruta `/scammers`, entrada en el nav lateral (icono `shield`) y CRUD de reportes.
- **Campos del reporte:** Nombre/Alias (obligatorio), varios Teléfonos (al menos 1), Dirección, Detalles, «Reportado por» (opcional) y fecha del reporte (por defecto hoy).
- **Normalización de teléfonos para comparar:** se quitan espacios, guiones, paréntesis, puntos y un `+` inicial; si el resultado es `53` + 8 dígitos (celular cubano con prefijo país) se quita el `53`. Se guardan los teléfonos tal como los escribió el usuario (`phones`) y los normalizados (`phones_normalized`), calculados **siempre** por el servicio a partir de `phones`.
- **Coincidencia:** intersección de arrays en PostgREST (`.overlaps('phones_normalized', [...])`, operador `&&` de Postgres) con índice GIN sobre `phones_normalized`. La columna `phones` (cruda) se muestra en la UI; la búsqueda usa solo la normalizada.
- **Alerta SweetAlert2:** icono warning, título «Teléfono reportado como estafador», HTML con todos los reportes coincidentes (todos los campos escapados) y botones «Continuar» / «Cancelar». «Cancelar», Esc o clic fuera no cierran el formulario ni pierden lo escrito. «Continuar» sigue con el guardado.
- **La alerta nunca bloquea:** sin teléfono, vacío o inválido → continúa sin consultar; si la consulta falla → toast de error «No se pudo comprobar la lista de estafadores» y continúa; si hay coincidencias → decide el usuario.
- **Dónde se comprueba:**
  - **Pedido normal** (`OrderFormDialogComponent`): cliente de la lista → su `phone`; cliente de nombre libre → campo opcional «Teléfono (opcional)» añadido al formulario, que **se guarda** en `orders.customer_phone` (vía `OrderInput.customerPhone`).
  - **Venta mayorista** (`WholesaleOrderFormDialogComponent`, T11): cliente de la lista → su `phone`; nombre libre → `customerPhone` (mismo criterio; **se guarda** en `wholesale_orders.customer_phone` vía `WholesaleOrderInput.customerPhone`).
  - **Reserva de importación** (`ImportReservationFormDialogComponent`, T12): cliente elegible de la lista → su `phone` (no hay teléfono libre; no se guarda teléfono en la reserva).
- **El teléfono escrito para nombre libre SÍ se persiste** en pedidos (`orders.customer_phone`) y ventas mayoristas (`wholesale_orders.customer_phone`), confirmado por el usuario el 2026-12-26. Se recorta (`trim`) y si queda vacío se envía `undefined`/`null`. En el detalle de pedido/venta se muestra si existe. La reserva de importación no guarda teléfono.
- **Borrado lógico** (`deleted_at`) del reporte, como el resto de catálogos; `list` y `findByPhones` excluyen los eliminados.
- **Sin unicidad de teléfono entre reportes:** un mismo teléfono puede estar en varios reportes; la alerta los muestra todos.
- **Supuestos confirmados por el usuario (2026-12-26):**
  1. El teléfono de nombre libre **sí se persiste** en pedidos y ventas mayoristas (además de usarse para la comprobación); en reservas de importación no hay teléfono libre.
  2. Borrado lógico de reportes (desaparecen de la lista y de las comprobaciones, pero quedan en BD).
  3. Varios reportes pueden compartir teléfono y la alerta los muestra todos.
  4. Un fallo de red al consultar la lista de estafadores avisa con toast y deja continuar la venta.

## Specs

### S1. Dominio puro de estafadores (`web/src/app/core/scammer.ts`)
- **Tipos:** `Scammer { id; name; phones: string[]; phonesNormalized: string[]; address?; details?; reportedBy?; reportedAt: string /* 'YYYY-MM-DD' */; createdAt; updatedAt; deletedAt? }`; `ScammerInput { name; phones: string[]; address?; details?; reportedBy?; reportedAt: string }`; `ScammerRow` (snake_case, `phones`/`phones_normalized` pueden ser `null`, `deleted_at?`); `ScammerWriteRow` (columnas escribibles: `name`, `phones`, `phones_normalized`, `address`, `details`, `reported_by`, `reported_at`).
- **`normalizePhone(raw: string): string`:** quita `\s`, `-`, `(`, `)`, `.`; quita un `+` inicial; si el resultado cumple `/^53\d{8}$/` quita el prefijo `53`. No elimina otros caracteres (así `isValidPhone` rechaza texto inválido). Idempotente.
- **`normalizePhones(phones: readonly string[]): string[]`:** normaliza cada teléfono, descarta vacíos y deduplica preservando el orden.
- **`isValidPhone(normalized: string): boolean`:** `/^\d{6,15}$/`.
- **`isValidIsoDate(value: string): boolean`:** `'YYYY-MM-DD'` con fecha real (round-trip con `Date.UTC`).
- **`formatReportedDate(value: string): string`:** `'2026-12-26'` → `'26/12/2026'`; valor vacío o inválido → `'—'`.
- **`validateScammerInput(input: ScammerInput): string[]`** (lista vacía = válido):
  - nombre vacío/espacios → `'El nombre es obligatorio'`.
  - `normalizePhones(input.phones)` vacío (ningún teléfono no vacío tras normalizar) → `'Agrega al menos un teléfono'`.
  - algún teléfono normalizado que no cumpla `isValidPhone` (p. ej. `'12'` o `'abc'`) → `'Teléfono inválido: usa entre 6 y 15 dígitos'` (una sola vez).
  - `reportedAt` inválido → `'La fecha del reporte es inválida'`.
- **`matchesScammerQuery(scammer: Scammer, query: string): boolean`:** query vacía/espacios → `true`. Texto: `name`, `address`, `details` o `reportedBy` contienen el query en minúsculas (trim). Teléfono: si `normalizePhone(query)` es solo dígitos (`/^\d+$/`), coincide si algún `phonesNormalized` incluye esos dígitos.
- **`mapScammer(row: ScammerRow): Scammer`:** `phones: row.phones ?? []`, `phonesNormalized: row.phones_normalized ?? []`, `address/details/reportedBy` vacíos o `null` → `undefined`, `deletedAt: row.deleted_at ?? undefined`.
- **`toScammerRow(input: ScammerInput): ScammerWriteRow`:** `name` trim; `phones` con trim sin vacíos; `phones_normalized: normalizePhones(input.phones)`; `address/details/reported_by` trim o `null`; `reported_at: input.reportedAt`.
- **Aceptación (valores fijados en tests):**
  - `normalizePhone('+53 5555-1234') === '55551234'`
  - `normalizePhone('53 5555 1234') === '55551234'`
  - `normalizePhone('+5355551234') === '55551234'`
  - `normalizePhone('5555-1234') === '55551234'`
  - `normalizePhone('(5555) 12.34') === '55551234'`
  - `normalizePhone('  +53 5555 1234  ') === '55551234'`
  - `normalizePhone('531234567890') === '531234567890'` (empieza por `53` pero no es `53` + 8 dígitos)
  - `normalizePhone('abc') === 'abc'`; `isValidPhone('abc') === false`; `isValidPhone('12345') === false`; `isValidPhone('123456') === true`; `isValidPhone('55551234') === true`
  - `normalizePhone(normalizePhone(x)) === normalizePhone(x)` para `'+53 5555-1234'` y `'53 5555 1234'`
  - `normalizePhones(['+53 5555-1234', '55551234', '   ', '5555 1234'])` → `['55551234']`
  - `formatReportedDate('2026-12-26') === '26/12/2026'`; `formatReportedDate('') === '—'`; `formatReportedDate('no-es-fecha') === '—'`
  - `validateScammerInput` con nombre vacío / sin teléfonos / teléfono `'12'` / fecha `'2026-02-30'` devuelve el error correspondiente; input completo válido → `[]`.
  - `matchesScammerQuery`: encuentra por nombre en mayúsculas/minúsculas, por dirección y por teléfono (`'+53 5555-1234'`, `'5555'`); no coincide con otro texto ni con otro teléfono.
  - `mapScammer` con `phones: null` → `[]`; `toScammerRow` normaliza y recorta.

### S2. Tabla y servicio de estafadores (`ScammerService`)
- Migración `supabase/migrations/0005_scammers.sql` con la tabla `scammers` (DDL exacto en «Modelo de datos»), trigger `set_updated_at`, índice GIN en `phones_normalized`, RLS `owner_all` para `authenticated` y grants DML a `authenticated`.
- `ScammerService` (en `web/src/app/features/scammers/scammer.service.ts`):
  - `list(): Promise<Scammer[]>` — `deleted_at is null`, orden `reported_at desc`, `created_at desc`.
  - `get(id: string): Promise<Scammer | null>` — `maybeSingle`, `deleted_at is null`.
  - `create(input: ScammerInput): Promise<Scammer>` — valida con `validateScammerInput`; si hay errores lanza `Error(errores.join('. '))` sin llamar a Supabase; inserta `toScammerRow(input)` y devuelve la fila mapeada.
  - `update(id: string, input: ScammerInput): Promise<Scammer>` — valida, actualiza con `toScammerRow(input)` (recalcula `phones_normalized`) y devuelve la fila mapeada.
  - `remove(id: string): Promise<void>` — soft delete: `deleted_at = new Date().toISOString()`.
  - `findByPhones(phones: readonly string[]): Promise<Scammer[]>` — normaliza y filtra teléfonos válidos (`normalizePhones(phones).filter(isValidPhone)`); si no queda ninguno devuelve `[]` sin consultar; si hay, consulta `select('*')` con `.is('deleted_at', null).overlaps('phones_normalized', normalized)` y mapea.
- **Aceptación (tests con Supabase mockeado, mismo patrón que `order.service.spec.ts`, añadiendo `is` y `overlaps` al builder):**
  - `create` inválido (sin nombre o con teléfono `'12'`) lanza y no llama a `from`.
  - `create` válido inserta `name`, `phones`, `phones_normalized: ['55551234']`, `reported_by: null` (si no se envió) y `reported_at`.
  - `update` recalcula `phones_normalized` y recorta campos vacíos a `null`.
  - `remove` hace `update({ deleted_at })` con `eq('id', id)` (no `delete`).
  - `findByPhones(['+53 5555-1234', '5555 1234', 'x'])` consulta `.is('deleted_at', null)` y `.overlaps('phones_normalized', ['55551234'])`.
  - `findByPhones(['', '12'])` devuelve `[]` sin consultar.

### S3. Sección Estafadores (lista, diálogo, ruta y nav)
- Ruta hija del shell: `{ path: 'scammers', component: ScammersComponent, title: 'Estafadores — Gestor de Ventas' }` (protegida por el `authGuard` del padre).
- Nav lateral: `{ path: '/scammers', label: 'Estafadores', icon: 'shield' }` después de «Mayoristas»; import `Shield` de `@primeicons/angular/shield` y `@case ('shield')` con `<svg data-p-icon="shield" class="nav-icon" [class.active-icon]="rla.isActive" aria-hidden="true"></svg>`.
- **`ScammersComponent`** (`scammers.component.ts/.html/.scss`):
  - Carga `scammerService.list()`; estados `loading`, `errorMessage`, `scammers`, `query` (señal del buscador).
  - `filtered = computed(() => scammers().filter(s => matchesScammerQuery(s, query())))`.
  - Tabla: Nombre/Alias, Teléfonos (lista), Dirección, «Reportado por», Fecha (`formatReportedDate`), Acciones (Editar / Eliminar).
  - «Nuevo reporte» abre `ScammerFormDialogComponent` con `data: null`; Editar con `data: scammer`; al cerrarse con resultado: `create` o `update`, toast de éxito y recarga; en edición el diálogo se abre con `header: 'Editar reporte'` y en alta `header: 'Nuevo reporte'`.
  - Eliminar: `confirmAction` (título «¿Eliminar reporte?», texto con el nombre, botón «Eliminar»); si confirma, `remove`, toast y recarga; si cancela, no llama al servicio.
  - Estados de carga, error (con reintento) y lista vacía; el buscador filtra en vivo.
- **`ScammerFormDialogComponent`** (`MODAL_DATA: Scammer | null`, devuelve `ScammerInput | undefined`):
  - Controles: `name` (required), `phones` (`FormArray` de `FormControl<string>`, arranca con 1; «Agregar teléfono» añade; quitar oculto/deshabilitado cuando solo queda 1), `address`, `details`, `reportedBy`, `reportedAt` (`Date` con `DateValueAccessorDirective`; en alta por defecto hoy `new Date()`, en edición la fecha del reporte).
  - En edición rellena todos los campos y los teléfonos del reporte.
  - `submit()`: arma `ScammerInput` con `phones` recortados sin vacíos y `reportedAt: toIsoDate(date)` (o `''` si no hay fecha); llama `validateScammerInput`; si hay errores los muestra en `formError` sin cerrar; si no, `dialogRef.close(input)`.
  - Plantilla con `id="scammer-form"`, botones Cancelar / «Crear reporte» o «Guardar cambios».
- **Aceptación:**
  - `shell.component.spec.ts`: el nav contiene `/scammers` con etiqueta «Estafadores» y `svg[data-p-icon="shield"]` con hijos (el test existente de iconos sigue pasando).
  - `scammers.component.spec.ts`: la configuración de `routes` contiene la ruta `scammers` con `title: 'Estafadores — Gestor de Ventas'`; la lista pinta teléfonos y fechas; el buscador filtra por nombre y por teléfono (`+53 5555-1234`); «Nuevo reporte» abre el diálogo con `null`; Editar lo abre con el reporte; Eliminar confirma y llama a `remove` (y no lo llama si se cancela).
  - `scammer-form-dialog.component.spec.ts`: crear con 2 teléfonos devuelve `ScammerInput` con nombre, 2 teléfonos, dirección, detalles, reportado por y `reportedAt` `'YYYY-MM-DD'`; sin nombre no cierra y muestra `formError`; sin teléfonos muestra `formError`; teléfono `'12'` muestra `formError`; edición carga los datos guardados y la fecha como `Date`.

### S4. Alerta por teléfono (`scammer-alert.ts` + `ScammerAlertService`)
- **`web/src/app/shared/ui/scammer-alert.ts`**:
  - `escapeHtml(value: string): string` — escapa `&` → `&amp;`, `<` → `&lt;`, `>` → `&gt;`, `"` → `&quot;`, `'` → `&#39;` (en ese orden, con una sola pasada sobre `[&<>"']`).
  - `buildScammerAlertHtml(scammers: Scammer[]): string` — `<p>Se encontró el teléfono en la lista de estafadores:</p>` + `<ul>` con un `<li>` por reporte: `<strong>{name}</strong>`, teléfonos (unidos por `, `), y solo si existen: Dirección, Detalles, Reportado por, y siempre `Fecha del reporte: {formatReportedDate(reportedAt)}`. **Todos** los valores pasan por `escapeHtml`.
  - `showScammerAlert(scammers: Scammer[]): Promise<boolean>` — `Swal.fire({ icon: 'warning', title: 'Teléfono reportado como estafador', html: buildScammerAlertHtml(scammers), confirmButtonText: 'Continuar', cancelButtonText: 'Cancelar', showCancelButton: true, reverseButtons: true, focusCancel: true })`; devuelve `result.isConfirmed` (`true` = continuar, `false` = cancelar/cerrar).
- **`web/src/app/features/scammers/scammer-alert.service.ts`** — `ScammerAlertService.confirmIfReported(phone: string | null | undefined): Promise<boolean>`:
  - Sin teléfono, o `normalizePhone(phone)` vacío, o `!isValidPhone(normalizePhone(phone))` → `true` sin consultar.
  - `scammerService.findByPhones([phone])`; si lanza → `console.error(...)`, `showToast('error', 'No se pudo comprobar la lista de estafadores')` y `true`.
  - Sin coincidencias → `true`; con coincidencias → `showScammerAlert(matches)`.
- **Aceptación (tests):**
  - `escapeHtml('&<>"\'') === '&amp;&lt;&gt;&quot;&#39;'`.
  - `buildScammerAlertHtml` con nombre `'<img src=x onerror="alert(1)">'`: el HTML no contiene `<img`, sí contiene `&lt;img`; incluye la fecha `26/12/2026`; omite «Dirección» si el reporte no la tiene.
  - `showScammerAlert` (mock de `sweetalert2/dist/sweetalert2.esm.all.js` como en `swal.spec.ts`): `isConfirmed: true` → `true`; `{ isConfirmed: false, isDismissed: true }` → `false`; `Swal.fire` recibe `icon: 'warning'`, `showCancelButton: true`, `html` y los textos de los botones.
  - `ScammerAlertService` (mock de `ScammerService`, Swal mockeado): `undefined`, `'   '` y `'12'` devuelven `true` sin llamar `findByPhones`; sin coincidencias → `true`; con coincidencia + confirmar → `true` y Swal con `icon: 'warning'`; con coincidencia + cancelar → `false`; `findByPhones` rechaza → `true` y toast de error (`toast: true`, `icon: 'error'`).

### S5. Integración en formularios de venta
- **`OrderFormDialogComponent`**:
  - Nuevo control `customerPhone` en el `form` (**sí forma parte de `OrderInput.customerPhone`**). Input visible solo cuando `isFreeCustomer()`, etiqueta «Teléfono (opcional)», `type="tel"`, `autocomplete="off"`.
  - `submit()` pasa a `async` y usa señal `submitting = signal(false)`: si el formulario es inválido → `markAllAsTouched()` y salir; si `submitting()` → salir; activa `submitting`; teléfono a comprobar = cliente de lista → `selectedCustomer?.phone`, nombre libre → `customerPhone`; `const proceed = await scammerAlert.confirmIfReported(phone)`; si `!proceed` → no cierra; si procede → `dialogRef.close(input)` con `customerPhone: customerPhone.trim() || undefined` solo cuando es nombre libre (con cliente de lista, `customerPhone` undefined); `finally` → `submitting.set(false)`.
  - Botón «Crear pedido»: `[disabled]="form.invalid || submitting()"`.
  - `OrderDetailComponent`: muestra «Teléfono: {{ o.customerPhone }}» si existe.
- **`WholesaleOrderFormDialogComponent`** (creado en T11 de `productos-mayoristas.md`): mismo patrón en `submit()` (async, `submitting`, `confirmIfReported`): cliente de lista → su `phone`; nombre libre → `customerPhone`. `WholesaleOrderInput.customerPhone` incluye el teléfono recortado (solo nombre libre) y se persiste en `wholesale_orders.customer_phone`; el detalle lo muestra si existe.
- **`ImportReservationFormDialogComponent`** (creado en T12): mismo patrón; el teléfono a comprobar es `selectedCustomer?.phone` (el cliente sale de la lista de elegibles). `ImportReservationInput` no incluye teléfono.
- La cancelación en la alerta deja el diálogo abierto con todos los campos intactos; no se muestra ningún toast adicional.
- **Aceptación (tests):**
  - `order-form-dialog.component.spec.ts` (añade `{ provide: ScammerAlertService, useValue: { confirmIfReported: confirmSpy } }` y `await` en los `submit()` existentes):
    - con nombre libre aparece el campo `customerPhone`; al enviar con `'+53 5555-1234'` se llama `confirmIfReported('+53 5555-1234')` y `dialogRef.close` recibe el `OrderInput` con `customerPhone: '+53 5555-1234'` (recortado; vacío → `undefined`).
    - con cliente de la lista se llama `confirmIfReported(customer.phone)` (o `undefined` si no tiene teléfono) y el `OrderInput` no incluye `customerPhone`.
    - si `confirmIfReported` resuelve `false`, `close` no se llama y el formulario conserva sus valores; si resuelve `true`, `close` se llama una vez.
    - doble llamada a `submit()` mientras la comprobación está pendiente no duplica `close` ni la consulta.
  - `wholesale-order-form-dialog.component.spec.ts`: mismas pruebas para cliente de lista, nombre libre (`customerPhone`) y cancelación.
  - `import-reservation-form-dialog.component.spec.ts`: `confirmIfReported` recibe el `phone` del cliente seleccionado; cancelar no cierra; continuar cierra con `ImportReservationInput`.

## Modelo de datos — `supabase/migrations/0005_scammers.sql`

Re-ejecutable (estilo `0003_auto_sku.sql`): `create table if not exists`, `drop trigger if exists`, `create index if not exists`, `drop policy if exists`, grants explícitos DML a `authenticated` (patrón `0002_grants.sql`). Sin acceso para `anon`.

```sql
-- gestor-ventas — Estafadores reportados por proveedores
-- Los teléfonos normalizados los calcula siempre la aplicación (ScammerService)
-- a partir de `phones`; la búsqueda usa `phones_normalized` con índice GIN.

-- Teléfono opcional del cliente de nombre libre en pedidos normales.
-- (La venta mayorista ya lo guarda en wholesale_orders.customer_phone, 0004.)
alter table public.orders add column if not exists customer_phone text;

create table if not exists public.scammers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phones text[] not null default '{}',
  phones_normalized text[] not null default '{}',
  address text,
  details text,
  reported_by text,
  reported_at date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint scammers_name_check check (btrim(name) <> ''),
  constraint scammers_phones_check check (
    cardinality(phones) > 0 and cardinality(phones_normalized) > 0
  )
);

drop trigger if exists scammers_updated_at on public.scammers;
create trigger scammers_updated_at before update on public.scammers
  for each row execute function set_updated_at();

create index if not exists scammers_phones_normalized_gin_idx
  on public.scammers using gin (phones_normalized);
create index if not exists scammers_deleted_idx on public.scammers (deleted_at);
create index if not exists scammers_reported_at_idx on public.scammers (reported_at desc);

alter table public.scammers enable row level security;

drop policy if exists owner_all on public.scammers;
create policy owner_all on public.scammers for all to authenticated
  using (true) with check (true);

grant select, insert, update, delete on table public.scammers to authenticated;
```

Notas de integridad:
- `phones_normalized` y el número de elementos de ambos arrays se validan en `validateScammerInput` y en `ScammerService`; Postgres solo exige que ambos arrays no estén vacíos y que `name` no sea vacío.
- `findByPhones` usa `.overlaps('phones_normalized', normalized)` (PostgREST `ov` → operador `&&`), cubierto por el índice GIN.
- No hay FK a clientes ni a proveedores: un estafador es un registro independiente.
- `orders.customer_phone` es nullable y sin default: pedidos existentes quedan con `NULL`; esquema re-ejecutable con `add column if not exists`.

Down destructivo (NO ejecutar sin autorización explícita; pierde todos los reportes y los teléfonos guardados en pedidos):

```sql
drop table if exists public.scammers cascade;
alter table public.orders drop column if exists customer_phone;
```

## Tasks

- [x] E1 -> S1: Dominio puro de estafadores (`core/scammer.ts`: normalización, validación, búsqueda y mapeos)
- [x] E2 -> S2: Migración `0005_scammers.sql` + `ScammerService`
- [x] E3 -> S3: UI Estafadores (lista, diálogo, ruta `/scammers`, nav `shield`)
- [x] E4 -> S4: Alerta SweetAlert2 (`shared/ui/scammer-alert.ts` + `ScammerAlertService`)
- [x] E5 -> S5: Integración en formularios de venta (pedido normal, venta mayorista, reserva de importación) — requiere T11 y T12 de `productos-mayoristas.md`
- [x] E6 -> S4/S5: Verificación integral, README y gates

## Execution Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` (o `subagent-driven-development` si el usuario lo elige) para implementar tarea por tarea con TDD. Marcar cada paso con `- [ ]`.

**Goal:** Añadir la sección privada «Estafadores» (CRUD de reportes con teléfonos normalizados) y la alerta SweetAlert2 no bloqueante al registrar pedidos normales, ventas mayoristas y reservas de importación cuando el teléfono del cliente coincide con un reporte.

**Architecture:** Angular 22 standalone + signals + Reactive Forms; Supabase JS como capa de datos; lógica pura en `core/scammer.ts` (normalización de teléfonos, validación, búsqueda y mapeos). La tabla única `scammers` guarda `phones text[]` y `phones_normalized text[]`; la coincidencia se resuelve en Postgres con `.overlaps` + índice GIN. La alerta vive en `shared/ui/scammer-alert.ts` (helpers puros + SweetAlert2) y se orquesta con `ScammerAlertService` inyectado en los tres formularios de venta.

**Tech Stack:** Angular 22.3, Vitest 5 + jsdom, `@supabase/supabase-js` 2.121 (`.overlaps`), SweetAlert2 (helpers `swal.ts`), `@primeicons/angular` (`shield`, `plus`, `trash`, `pencil`, `search`, `times`, `check`), Cloudflare Pages (`gestorventas`).

**Spec:** `odd/tasks/estafadores.md` (Specs S1–S5 de este documento).

### Global Constraints

- Responder y nombrar UI/mensajes en español; código e identificadores en inglés (patrón del repo).
- **Nunca** inyectar datos de reportes como HTML sin `escapeHtml`; `buildScammerAlertHtml` escapa nombre, teléfonos, dirección, detalles y «reportado por».
- La comprobación **nunca bloquea** una venta: sin teléfono/vacío/inválido → continúa sin consultar; error de consulta → toast de error y continúa; coincidencia → el usuario decide (Continuar = guarda; Cancelar = permanece en el formulario con los datos intactos).
- El teléfono de nombre libre **se comprueba y se guarda**: viaja en `OrderInput.customerPhone` → `orders.customer_phone` y en `WholesaleOrderInput.customerPhone` → `wholesale_orders.customer_phone` (recortado; vacío → `undefined`/`null`). Con cliente de la lista no se envía `customerPhone` (el teléfono de la ficha ya está en `customers.phone`). La reserva de importación no guarda teléfono.
- `phones_normalized` se calcula siempre en `toScammerRow`/`ScammerService` a partir de `phones`; nunca se confía en valores normalizados externos.
- RLS `owner_all` para `authenticated` y grants explícitos DML a `authenticated` en `scammers`; `anon` sin acceso; nunca `service_role` en frontend.
- Migración re-ejecutable estilo `0003_auto_sku.sql`; **no aplicar** a Supabase producción sin autorización explícita (Gate G1).
- Borrado lógico (`deleted_at`); `list`, `get` y `findByPhones` excluyen eliminados.
- No hacer commit/push ni desplegar sin pedido explícito (Gate G2). No tocar `gestor-ventas.pages.dev`.
- Tests y build antes de cerrar: `cd web && npx ng test --watch=false` y `npx ng build`.
- Datos personales de terceros: la sección solo es accesible tras login y los datos no se muestran fuera de la sección y de la alerta.

### Review Focus

1. **Normalización y coincidencias:** `+53`, espacios, guiones, paréntesis y puntos producen el mismo teléfono normalizado; `normalizePhone` es idempotente; un teléfono inválido o vacío no consulta la BD; `.overlaps` usa la columna normalizada. Caso cubano: `53` + 8 dígitos quita el `53`; `531234567890` (12 dígitos) no lo quita.
2. **XSS en la alerta:** nombre/dirección/detalles/«reportado por» con `<img onerror>` o `<script>` se muestran como texto escapado en `buildScammerAlertHtml`; campos opcionales vacíos no generan filas vacías.
3. **No bloqueo y control de flujo:** sin coincidencia continúa y cierra el diálogo; con coincidencia y Cancelar no cierra ni pierde el formulario; con Continuar cierra y guarda; error de red en la comprobación muestra toast y permite continuar; doble clic en guardar no lanza comprobaciones ni cierres duplicados.
4. **Teléfono de nombre libre comprobado y persistido:** viaja en `OrderInput.customerPhone`/`WholesaleOrderInput.customerPhone` y se inserta recortado en `orders.customer_phone`/`wholesale_orders.customer_phone` (vacío → `null`); con cliente de la lista no se envía `customerPhone` y la comprobación usa el `phone` de su ficha; la reserva de importación no guarda teléfono.
5. **Seguridad y borrado:** `scammers` tiene RLS `owner_all`, grants solo a `authenticated`; `remove` es soft delete y `list`/`get`/`findByPhones` excluyen `deleted_at`; el borrado pide confirmación; sin secretos en el diff.

---

### Task E1: Dominio puro de estafadores

**Files:**
- Create: `web/src/app/core/scammer.ts`, `web/src/app/core/scammer.spec.ts`

**Interfaces:**
- Produces en `web/src/app/core/scammer.ts`:
  - `Scammer`, `ScammerInput`, `ScammerRow`, `ScammerWriteRow`.
  - `normalizePhone(raw: string): string`; `normalizePhones(phones: readonly string[]): string[]`; `isValidPhone(normalized: string): boolean`; `isValidIsoDate(value: string): boolean`; `formatReportedDate(value: string): string`.
  - `validateScammerInput(input: ScammerInput): string[]`; `matchesScammerQuery(scammer: Scammer, query: string): boolean`; `mapScammer(row: ScammerRow): Scammer`; `toScammerRow(input: ScammerInput): ScammerWriteRow`.
- Consumes: nada.

- [x] **Step 1: Tests fallidos** en `scammer.spec.ts` con todos los valores fijados de S1: normalización (`+53`, `53`, `+5355551234`, guiones, paréntesis, puntos, espacios, idempotencia, `531234567890`, `abc`), validez (5/6/8 dígitos, texto), `normalizePhones` dedupe, `formatReportedDate`, `validateScammerInput` (nombre vacío, sin teléfonos, teléfono inválido, fecha `'2026-02-30'`, válido), `matchesScammerQuery` (nombre, dirección, teléfono con `+53`, prefijo `5555`, sin coincidencia), `mapScammer` (nulos → defaults) y `toScammerRow` (trim, `phones_normalized`, opcionales vacíos → `null`).
- [x] **Step 2: Ejecutar** `cd web && npx ng test --watch=false --include="src/app/core/scammer.spec.ts"` → FAIL.
- [x] **Step 3: Implementar** `scammer.ts`.
- [x] **Step 4: Ejecutar** hasta PASS.
- [x] **Step 5: Commit** `feat: dominio puro de estafadores`. *(omitido por ruling: sin commits hasta Gate G2)*

### Task E2: Migración 0005 + `ScammerService`

**Files:**
- Create: `supabase/migrations/0005_scammers.sql` (DDL exacto de la sección «Modelo de datos»; NO aplicar a Supabase)
- Create: `web/src/app/features/scammers/scammer.service.ts`, `scammer.service.spec.ts`

**Interfaces:**
- Consumes: `Scammer`, `ScammerInput`, `ScammerRow`, `mapScammer`, `toScammerRow`, `normalizePhones`, `isValidPhone`, `validateScammerInput` de `core/scammer.ts`; `supabase` de `core/supabase.client`.
- Produces `ScammerService`:
  - `list(): Promise<Scammer[]>`
  - `get(id: string): Promise<Scammer | null>`
  - `create(input: ScammerInput): Promise<Scammer>`
  - `update(id: string, input: ScammerInput): Promise<Scammer>`
  - `remove(id: string): Promise<void>`
  - `findByPhones(phones: readonly string[]): Promise<Scammer[]>`

- [x] **Step 1: Tests fallidos** en `scammer.service.spec.ts` con Supabase mockeado (mismo patrón que `order.service.spec.ts`, builder con `is` y `overlaps`): `create` inválido lanza y no llama a `from`; `create` válido inserta payload con `phones_normalized: ['55551234']`; `update` recalcula normalizados; `remove` hace `update({ deleted_at })` + `eq('id', id)`; `findByPhones(['+53 5555-1234', '5555 1234', 'x'])` llama `.is('deleted_at', null)` y `.overlaps('phones_normalized', ['55551234'])` y mapea; `findByPhones(['', '12'])` devuelve `[]` sin consultar; errores de Supabase se propagan (`throw new Error(error.message)`).
- [x] **Step 2: Ejecutar** → FAIL.
- [x] **Step 3: Crear `0005_scammers.sql`** (incluye `alter table public.orders add column if not exists customer_phone text;`; revisar sintaxis contra `0001`/`0002`/`0003`; NO aplicar) e implementar `ScammerService`.
- [x] **Step 4: Ejecutar** hasta PASS.
- [x] **Step 5: Commit** `feat: migración y servicio de estafadores`. *(omitido por ruling: sin commits hasta Gate G2)*

### Task E3: UI Estafadores (lista, diálogo, ruta y nav)

**Files:**
- Modify: `web/src/app/app.routes.ts`
- Modify: `web/src/app/features/shell/shell.component.ts`, `shell.component.html` (+ `shell.component.spec.ts`)
- Create: `web/src/app/features/scammers/scammers.component.ts`, `scammers.component.html`, `scammers.component.scss` (+ `scammers.component.spec.ts`)
- Create: `web/src/app/features/scammers/scammer-form-dialog.component.ts` (+ `scammer-form-dialog.component.spec.ts`)

**Interfaces:**
- Consumes: `ScammerService`, `Scammer`, `ScammerInput`, `matchesScammerQuery`, `validateScammerInput`, `formatReportedDate`; `ModalService`, `MODAL_DATA`, `ModalRef`; `confirmAction`, `showToast`; `DateValueAccessorDirective`, `toIsoDate`; iconos `Plus`, `Pencil`, `Trash`, `Search`.
- Produces:
  - Ruta hija `scammers` con `ScammersComponent` y `title: 'Estafadores — Gestor de Ventas'`.
  - Nav: `{ path: '/scammers', label: 'Estafadores', icon: 'shield' }` tras `{ path: '/wholesale', ... }`; import `Shield` de `@primeicons/angular/shield`; `@case ('shield')` en `shell.component.html`.
  - `ScammersComponent`: señales `loading`, `errorMessage`, `scammers`, `query`; `filtered` computada; métodos `nuevoReporte()`, `editar(scammer)`, `eliminar(scammer)`, `cargar()`; `formatDate = formatReportedDate`.
  - `ScammerFormDialogComponent`: `MODAL_DATA: Scammer | null`; devuelve `ScammerInput | undefined`; formulario con `name`, `phones` (`FormArray`), `address`, `details`, `reportedBy`, `reportedAt` (`Date`); `formError`; «Agregar teléfono» / quitar; `submit()`.

- [x] **Step 1: Tests fallidos de shell/ruta/diálogo/lista** (descritos en la aceptación de S3):
  - `shell.component.spec.ts`: enlace `/scammers` con icono `svg[data-p-icon="shield"]` no vacío.
  - `scammer-form-dialog.component.spec.ts`: alta válida con 2 teléfonos, sin nombre, sin teléfonos, teléfono `'12'`, edición precargada, `reportedAt` convertido con `toIsoDate`.
  - `scammers.component.spec.ts`: configuración de `routes` (ruta `scammers` + título), render de lista, filtro por nombre y por `+53 5555-1234`, abrir alta/edición, eliminar con confirmación (y cancelación).
- [x] **Step 2: Ejecutar** los specs → FAIL.
- [x] **Step 3: Implementar** ruta, shell (import + nav + `@case`), componente de lista, plantilla/estilos y diálogo.
- [x] **Step 4: Ejecutar** hasta PASS, incluido `shell.component.spec.ts` existente.
- [x] **Step 5: Commit** `feat: sección Estafadores con lista y formulario de reportes`. *(omitido por ruling: sin commits hasta Gate G2)*

### Task E4: Alerta por teléfono (SweetAlert2 + `ScammerAlertService`)

**Files:**
- Create: `web/src/app/shared/ui/scammer-alert.ts`, `scammer-alert.spec.ts`
- Create: `web/src/app/features/scammers/scammer-alert.service.ts`, `scammer-alert.service.spec.ts`

**Interfaces:**
- Consumes: `Scammer`, `normalizePhone`, `isValidPhone`, `formatReportedDate` de `core/scammer.ts`; `ScammerService`; `showToast` de `shared/ui/swal`; `Swal` de `sweetalert2/dist/sweetalert2.esm.all.js`.
- Produces:
  - `escapeHtml(value: string): string`.
  - `buildScammerAlertHtml(scammers: Scammer[]): string`.
  - `showScammerAlert(scammers: Scammer[]): Promise<boolean>`.
  - `ScammerAlertService` con `confirmIfReported(phone: string | null | undefined): Promise<boolean>`.

- [x] **Step 1: Tests fallidos de `scammer-alert.spec.ts`** — `escapeHtml` con `&<>"'`; `buildScammerAlertHtml` escapa `'<img src=x onerror="alert(1)">'` (sin `<img`, con `&lt;img`), incluye fecha `26/12/2026`, omite Dirección si falta; `showScammerAlert` con mock de SweetAlert2 (como `swal.spec.ts`): confirmado → `true`, cancelado/descartado → `false`, opciones `icon: 'warning'`, `showCancelButton: true`, textos «Continuar»/«Cancelar».
- [x] **Step 2: Tests fallidos de `scammer-alert.service.spec.ts`** — mock de `ScammerService` (`{ findByPhones: vi.fn() }`) y de SweetAlert2: `confirmIfReported(undefined | '   ' | '12')` → `true` sin llamar `findByPhones`; sin coincidencias → `true`; con coincidencia y confirmar → `true`; con coincidencia y cancelar → `false`; `findByPhones` rechaza → `true` y llama `Swal.fire` con `{ toast: true, icon: 'error' }`.
- [x] **Step 3: Ejecutar** → FAIL.
- [x] **Step 4: Implementar** `scammer-alert.ts` y `scammer-alert.service.ts`.
- [x] **Step 5: Ejecutar** hasta PASS.
- [x] **Step 6: Commit** `feat: alerta SweetAlert2 por teléfono reportado`. *(omitido por ruling: sin commits hasta Gate G2)*

### Task E5: Integración en formularios de venta

**Prerrequisito:** T11 y T12 de `odd/tasks/productos-mayoristas.md` completadas (existen `WholesaleOrderFormDialogComponent` e `ImportReservationFormDialogComponent`).

**Files:**
- Modify: `web/src/app/features/orders/order-form-dialog.component.ts` (+ `order-form-dialog.component.spec.ts`)
- Modify: `web/src/app/features/wholesale/sales/wholesale-order-form-dialog.component.ts` (+ `.spec.ts`)
- Modify: `web/src/app/features/wholesale/imports/import-reservation-form-dialog.component.ts` (+ `.spec.ts`)

**Interfaces:**
- Inyecta `ScammerAlertService` en los tres diálogos.
- `OrderFormDialogComponent`: control `customerPhone` en el form (incluido en `OrderInput.customerPhone` solo para nombre libre, recortado, vacío → `undefined`); `submitting = signal(false)`; `submit(): Promise<void>` con `await scammerAlert.confirmIfReported(phone)` antes de `dialogRef.close(input)`; botón «Crear pedido» `[disabled]="form.invalid || submitting()"`. (El modelo `Order.customerPhone`, `OrderInput.customerPhone` y el insert `orders.customer_phone` ya se añadieron en T1 de `productos-mayoristas.md`; el detalle de pedido muestra el teléfono si existe.)
- `WholesaleOrderFormDialogComponent`: `submitting` + `submit()` async; teléfono = `selectedCustomer?.phone` (cliente de lista) o `customerPhone` (nombre libre); `WholesaleOrderInput` incluye `customerPhone` (solo nombre libre, recortado, vacío → `undefined`); `confirmIfReported` antes de cerrar; botón de guardar deshabilitado si `submitting()`.
- `ImportReservationFormDialogComponent`: `submitting` + `submit()` async; teléfono = `selectedCustomer?.phone`; `ImportReservationInput` no incluye teléfono; `confirmIfReported` antes de cerrar; botón de guardar deshabilitado si `submitting()`.

- [x] **Step 1: Actualizar tests fallidos** de los tres specs: proveer `{ provide: ScammerAlertService, useValue: { confirmIfReported: confirmSpy } }` con `confirmSpy.mockResolvedValue(true)` por defecto y `await` en los `submit()` existentes.
  - Pedido normal: campo `customerPhone` visible con nombre libre; con `'+53 5555-1234'` se llama `confirmIfReported('+53 5555-1234')` y `close` recibe `OrderInput` sin teléfono; con cliente de la lista se llama con `customer.phone`; si resuelve `false` no cierra y conserva valores; doble `submit()` pendiente no duplica `close`.
  - Venta mayorista: cliente de lista → su teléfono (y `WholesaleOrderInput` sin `customerPhone`); nombre libre → `customerPhone` (y `WholesaleOrderInput.customerPhone` con el teléfono recortado); cancelar no cierra; continuar cierra con `WholesaleOrderInput`.
  - Reserva de importación: `confirmIfReported` recibe el teléfono del cliente seleccionado; cancelar no cierra; continuar cierra con `ImportReservationInput` (sin teléfono).
- [x] **Step 2: Ejecutar** → FAIL.
- [x] **Step 3: Implementar** en los tres componentes (async + `submitting` + `confirmIfReported` + campo/plantilla).
- [x] **Step 4: Ejecutar** los tres specs y la suite completa de pedidos → PASS.
- [x] **Step 5: Commit** `feat: alerta de estafadores al registrar ventas`. *(omitido por ruling: sin commits hasta Gate G2)*

### Task E6: Verificación integral, README y gates

**Files:**
- Modify: `README.md` (contadores reales de specs/tests y breve descripción de la sección Estafadores)

- [x] **Step 1:** Ejecutar `cd web && npx ng test --watch=false` → todos los specs en verde. **Evidencia (2026-12-27):** 47 archivos / 341 tests PASS (incluye el test nuevo de `finance.service.spec` y el de `commission.service.spec` de los bugfixes T8/T9).
- [x] **Step 2:** Ejecutar `cd web && npx ng build` → build correcto (solo aviso preexistente de presupuesto > 500 kB). **Evidencia:** `main-KQ5QDQ73.js` 994.06 kB (209.30 kB transfer), `styles-ABG6PO2X.css` 18.72 kB (4.44 kB), inicial 1.01 MB (213.74 kB); único aviso de presupuesto excedido por 512.77 kB.
- [x] **Step 3: Revisión de seguridad del diff** — RLS `owner_all` y grants solo a `authenticated` en `scammers`; HTML de la alerta escapado; teléfono de nombre libre persistido solo en `orders.customer_phone` y `wholesale_orders.customer_phone` (recortado, vacío → `null`; nunca en reservas de importación); sin secretos; `.overlaps` parametrizado; validación en cliente y servicio; soft delete filtrado en `list`/`get`/`findByPhones`; sin `service_role`. **Evidencia:** verificado en Supabase producción (G1): `scammers` con RLS activa, policy `owner_all` solo `authenticated`, grants DML solo `authenticated` (`anon` sin privilegios), índice GIN `scammers_phones_normalized_gin_idx`, trigger `scammers_updated_at`, constraints `scammers_name_check`/`scammers_phones_check`; `orders.customer_phone` presente; sin `innerHTML`/`bypassSecurityTrust`/`eval` en `web/src`; `escapeHtml` en una pasada; `.overlaps('phones_normalized', ...)` parametrizado; soft delete filtrado en `list`/`get`/`findByPhones`.
- [x] **Step 4: Revisión de regresiones** — crear pedido normal sigue funcionando con `submit()` async y guarda `customer_phone`; venta mayorista y reserva cierran igual (la venta guarda `customer_phone`; la reserva no); Comisiones/Finanzas sin cambios por esta feature; README con contadores reales. **Evidencia:** specs de los 3 diálogos + `order.service`/`wholesale-order.service`/`import-reservation.service` en verde; la revisión de integración compartida detectó y corrigió con TDD 2 bugs reales de T8/T9 (LEFT JOIN en `CommissionService.list` y filtro por `expense_date` en `FinanceService`), ajenos a Estafadores; README actualizado (47 specs/341 tests, sección Estafadores y migraciones 0004/0005).
- [x] **Step 5: Commit** `docs: actualizar README con sección Estafadores` (si el usuario pidió commit). — **Omitido por ruling: sin commits hasta Gate G2.**
- [x] **Step 6: GATE G1 (bloqueante):** pedir autorización explícita al usuario para aplicar `0005_scammers.sql` a Supabase producción (misma vía que `0004_wholesale.sql`, sin imprimir secretos) y verificar tabla, trigger, índices (GIN), constraints, RLS y grants. Sin autorización, detenerse aquí. — **Aplicado y verificado en Supabase producción (2026-12-27, autorización explícita del usuario en el mismo G1 que `0004_wholesale.sql`):** `0005_scammers.sql` aplicada OK; verificados `orders.customer_phone`, tabla `scammers` (columnas, constraints, RLS, policy `owner_all` solo `authenticated`, grants DML solo `authenticated`, `anon` sin privilegios), índices (GIN `scammers_phones_normalized_gin_idx`, `scammers_deleted_idx`, `scammers_reported_at_idx`), trigger `scammers_updated_at` y `NOTIFY pgrst, 'reload schema'`.
- [ ] **Step 7: GATE G2 (bloqueante):** solo si el usuario pide explícitamente commit/push y despliegue: `git push`, `cd web && npx ng build && npx wrangler pages deploy dist/web/browser --project-name=gestorventas --branch=main` y verificar la URL publicada. **(Pendiente: sin autorización explícita; no se ejecutó commit/push/deploy.)**

## Log

L1. Solicitud (2026-12-26): «quiero crear dos nuevas secciones que necesito en el sistema: 1- Productos mayoristas, 2- Estafadores».
L2. Contexto del usuario: proveedores reportan estafadores; se necesita una lista privada de reportados (nombre/alias, varios teléfonos, dirección, detalles, reportado por opcional y fecha) y una alerta al registrar ventas cuando el teléfono coincide.
L3. Decisiones del brainstorming: sección privada «Estafadores» con ruta `/scammers` y nav `shield`; normalización de espacios/guiones/`+53` y guardado de `phones` + `phones_normalized`; índice GIN y `.overlaps`; alerta SweetAlert2 que avisa y permite continuar o cancelar sin bloquear; integración en pedidos normales (teléfono libre solo para comprobar), ventas mayoristas y reservas de importación; HTML de la alerta escapado.
L4. Supuestos a confirmar: teléfono de nombre libre no persistido; borrado lógico de reportes; varios reportes pueden compartir teléfono; un fallo de consulta avisa con toast y permite continuar.
L5. Ruta SDD Critical: este documento requiere aprobación explícita antes de escribir código, y autorización separada antes de aplicar `0005_scammers.sql` en Supabase y de desplegar.
L6. Aprobación (2026-12-26): plan aprobado; ejecución nativa (sin subagentes); supuestos confirmados con cambio en el supuesto 1: el teléfono de nombre libre **sí se guarda** en pedidos (`orders.customer_phone`, añadida en `0005_scammers.sql`) y ventas mayoristas (`wholesale_orders.customer_phone`, en `0004_wholesale.sql`). Borrado lógico, varios reportes por teléfono y fallo de red con toast + continuar confirmados. Regla de ejecución: sin commits ni rama nueva; todo queda en el working tree sobre `main` hasta autorización G2.
L7. Cierre E6 y G1 (2026-12-27): E1–E6 completos. Gate G1 autorizado por el usuario: `0005_scammers.sql` aplicada y verificada en Supabase producción (`lzcmbhuoyahztdzmorja`) junto con `0004_wholesale.sql` (corregida por `42710`: check inline renombrado a `import_reservations_total_nonnegative_check`): columnas, constraints, RLS, policy `owner_all` solo `authenticated`, grants DML solo `authenticated` (`anon` sin privilegios), índices (GIN `scammers_phones_normalized_gin_idx`), trigger `scammers_updated_at`, `orders.customer_phone` y `NOTIFY pgrst, 'reload schema'`. La revisión de integración compartida corrigió con TDD 2 regresiones reales de T8/T9 (no de Estafadores): `CommissionService.list` con LEFT JOIN `orders(*)` + exclusión en cliente y `FinanceService` filtrando gastos por `expense_date`. README actualizado (47 specs/341 tests, sección Estafadores, migraciones 0004/0005); suite final 47 archivos / 341 tests PASS; `npx ng build` OK (`main-KQ5QDQ73.js` 994.06 kB / 209.30 kB transfer; CSS 18.72 kB / 4.44 kB; inicial 1.01 MB / 213.74 kB; aviso preexistente >500 kB). G2 (commit/push/deploy) pendiente de autorización explícita.
