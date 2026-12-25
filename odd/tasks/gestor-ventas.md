# Feature: gestor-ventas — Sistema de gestión de ventas por comisión

**Status:** Fases 0–3 completas (branch `sdd/gestor-ventas`, 16 commits). Pendiente: deploy Cloudflare Pages (docs/deploy.md) y Fase 4 (app móvil, plan separado).
**Risk:** critical (auth, datos financieros, seguridad)
**Rollback:** no aplica — proyecto greenfield; nada construido aún

## Contexto y modelo de negocio

Negocio de intermediación (dropshipping por comisión): el dueño publica productos
en redes/sitios de venta, deriva el pedido al proveedor, el proveedor surte y
entrega, y el dueño cobra una comisión. NO es un POS: el SaaS no genera ventas,
solo lleva el control total del negocio.

Usuario único (el dueño). No hay multi-tenant, no hay condiciones de carrera
entre usuarios, no hay equipo. Aun así se aplican buenas prácticas de seguridad.

## Decisiones tomadas (con el usuario)

- **Ubicación:** proyecto nuevo fuera de `life-os`, en `C:\Users\DanysDev\projects\gestor-ventas`
- **Alcance:** MVP completo por fases (catálogo → pedidos → comisiones → finanzas → móvil)
- **Estructura:** dos repos separados — `gestor-ventas` (web) y `gestor-ventas-mobile` (APK)
- **Hosting web:** Cloudflare Pages
- **Comisiones:** configurables por producto (% o monto fijo)
- **Offline móvil:** lectura + escritura con cola de sincronización
- **Nombre proyecto:** `gestor-ventas`

## Stack

| Capa | Tecnología |
|---|---|
| Web SaaS | Angular 22+ (standalone), Angular Material, Supabase JS |
| Móvil | Angular Native (ng-native.com, Coralogix — basado en Expo), Supabase JS, SQLite local vía módulo Expo |
| Backend/datos | Supabase: Postgres + Auth + Storage + Realtime |
| Deploy web | Cloudflare Pages (CD desde Git) |
| Deploy móvil | APK vía NativeScript/Angular Native builds |

Notas:
- Sin Tailwind: Angular Material cubre el UI del admin.
- Estilos web: seguir skills `modern-web-guidance` (obligatoria para HTML/CSS/JS cliente) y `hallmark` (diseño profesional, no genérico) durante la implementación de UI.
- Las imágenes de producto viven en Supabase Storage (bucket privado + signed URLs); el móvil las cachea localmente para offline.

## Modelo de datos (borrador para revisión)

- `profiles` — usuario único (vinculado a `auth.users` de Supabase)
- `suppliers` — proveedores: nombre, contacto, notas, condiciones
- `products` — SKU, nombre, descripción, imágenes[], precio público,
  `supplier_id`, costo proveedor, `commission_type` (`percent`|`fixed`),
  `commission_value`, stock (nullable), estado (`draft`/`published`/`paused`)
- `channels` — canales de venta (Instagram, marketplace X, sitio propio...)
- `customers` — clientes finales: nombre, contacto, notas
- `orders` — pedido: cliente (ref o snapshot), canal, estado
  (`pending` → `sent_to_supplier` → `shipped` → `delivered`),
  más `cancelled` (permitido hasta antes de `delivered`) y `returned`
  (devolución/rechazo del proveedor). Transiciones hacia adelante;
  `cancelled`/`returned` son terminales. Totales, fecha.
- `order_items` — líneas de pedido: producto (snapshot de precio/comisión),
  cantidad, precios
- `commissions` — comisiones por pedido/ítem: monto calculado, estado
  (`pending`/`settled`), fecha de liquidación. **Liquidación manual**: el
  usuario marca comisiones como cobradas; el dashboard muestra
  pendiente vs cobrado. El estado `delivered` NO la cobra automáticamente.
- `expenses` — gastos del negocio (monto, categoría, fecha, nota)
- `fin_movements` o similar — ingresos (comisiones cobradas) y gastos para
  reportes financieros; puede derivarse de commissions+expenses
- `sync_meta` / cola local — solo en móvil: tabla SQLite de mutaciones pendientes

## Fases del MVP

- **Fase 0 — Cimientos:** crear `gestor-ventas`, proyecto Supabase, schema SQL
  con RLS, Auth email/password, CI → Cloudflare Pages, app Angular con login y
  layout Material (nav lateral, tema).
- **Fase 1 — Catálogo:** CRUD productos (con imágenes a Storage) y proveedores.
- **Fase 2 — Pedidos:** clientes, canales, pedidos con items y máquina de estados.
- **Fase 3 — Comisiones y finanzas:** cálculo de comisiones por pedido, gastos,
  dashboard de ingresos/gastos/neto.
- **Fase 4 — App móvil:** Angular Native conectada a Supabase, SQLite local,
  cola de mutaciones offline, sync al reconectar, cache de imágenes.
- **Fase 5+ — Iteración:** lo que surja (reportes, alertas, más módulos).

## Seguridad (aunque sea uso personal)

- Supabase Auth con email/password; RLS habilitado en todas las tablas
  (política simple: usuario autenticado = dueño).
- Secretos solo en variables de entorno / Supabase Vault; nunca en el repo.
- Bucket de Storage privado; acceso por signed URLs.
- Validación de inputs en cliente y constraints en Postgres.
- HTTPS en todas partes (Cloudflare Pages + Supabase lo dan gratis).

## Offline móvil (Fase 4)

- SQLite local como réplica de lectura de products, suppliers, orders, etc.
- Cola de mutaciones (insert/update/delete) que se reintenta al volver internet.
- Como hay un solo escritor, "last write wins" es suficiente; sin resolución
  de conflictos compleja.
- Sync: pull incremental por `updated_at` + push de cola pendiente.
- Imágenes cacheadas en filesystem para uso offline.

## No-goals (fuera de alcance inicial)

- Multi-usuario / multi-negocio / roles
- Generación de ventas o facturación fiscal
- Pasarela de pagos
- App store publishing (APK sideload por ahora)

## Criterios del builder (decididos en brainstorming)

- **Dashboard financiero:** selector de rango de fechas (mes actual por
  defecto), métricas: comisiones cobradas, comisiones pendientes, gastos,
  neto; tabla de movimientos. Sin gráficos complejos en v1.
- **Imágenes:** hasta ~6 por producto, Supabase Storage bucket privado con
  signed URLs; móvil las cachea en filesystem con LRU (~50MB).
- **Sync offline:** `updated_at` en todas las tablas; pull incremental por
  timestamp; soft-delete (tombstones) para no resucitar borrados; last-write-wins
  por registro (suficiente con un solo escritor).
- **Código compartido web/móvil:** dos repos separados; se duplican tipos
  e interfaces en v1 (poca lógica compartible real entre Angular Material y
  ng-native). Reevaluar si crece.
- **Stack móvil:** ng-native (alpha, basado en Expo). Riesgo aceptado por ser
  app de uso personal; fallback documentado: React Native + Expo puro.

## Specs (se detallan en writing-plans)

S1. Login con Supabase Auth; rutas protegidas; logout.
S2. CRUD completo de productos con imágenes en Storage.
S3. CRUD de proveedores; producto referencia proveedor.
S4. Registro de pedidos con items, estados y totales.
S5. Comisión por producto (% o fijo) reflejada en pedidos y reportes.
S6. Registro de gastos e ingresos; dashboard financiero.
S7. App móvil con las mismas entidades, offline read+write y sync.
S8. Deploy web funcional en Cloudflare Pages.

## Tasks

- [ ] T1 -> S1/S8: Scaffold web Angular, Supabase project, schema+RLS, CI/Pages
- [ ] T2 -> S2/S3: Módulo catálogo (productos + proveedores + imágenes)
- [ ] T3 -> S4: Módulo pedidos
- [ ] T4 -> S5/S6: Comisiones + finanzas + dashboard
- [ ] T5 -> S7: App móvil Angular Native + offline sync

## Execution Plan

Plan para Fases 0–3 (backend Supabase + web Angular completa y desplegable en
Cloudflare Pages). La Fase 4 (app móvil) tendrá su propio plan posterior.

**Goal:** SaaS web `gestor-ventas` funcional: login, catálogo (productos +
proveedores + imágenes), pedidos con estados, comisiones por producto con
liquidación manual, gastos y dashboard financiero, desplegado en Cloudflare
Pages.

**Architecture:** Angular 22+ standalone components + signals + Angular
Material (sidenav shell, tablas, formularios en diálogos). Supabase JS como
única capa de datos (Postgres + Auth + Storage). Lógica de negocio pura
(transiciones de pedido, cálculo de comisión) en funciones testeables.

**Tech Stack:** Angular CLI latest, Angular Material/CDK, @supabase/supabase-js,
Supabase (Postgres/Auth/Storage), Cloudflare Pages (`_redirects` SPA).

**Spec:** `odd/tasks/gestor-ventas.md` (este documento, secciones Specs S1–S6, S8)

### Global Constraints

- Angular standalone components + signals; sin NgModules.
- `commission_type` ∈ `('percent','fixed')`; `percent` → `commission = line_total * value / 100`; `fixed` → `commission = value * quantity`. `commission_value` siempre ≥ 0. Todo dinero `numeric(12,2)`, redondeo a 2 decimales.
- Estados de pedido: `pending → sent_to_supplier → shipped → delivered`; `cancelled` permitido desde cualquier estado excepto `delivered`/`cancelled`/`returned`; `returned` permitido desde `shipped`/`delivered`. `cancelled` y `returned` terminales. Orden cancelado/returned NO genera comisiones pendientes (las filas existen pero se excluyen de sumas vía join con orders).
- Soft delete (`deleted_at`) en suppliers, products, customers, channels, expenses. Orders NO se borran: se cancelan.
- `order_items` guarda snapshot: `product_name`, `unit_price`, `quantity`, `commission_amount` — sobrevive a cambios/borrado del producto.
- Máximo 6 imágenes por producto; bucket `product-images` privado, acceso por signed URLs; nunca `service_role` en el frontend.
- RLS: política `to authenticated using (true) with check (true)` en todas las tablas (usuario único = dueño).
- Secretos: solo `supabaseUrl` + `supabaseAnonKey` en `src/environments/environment.ts` (la anon key es pública por diseño, protegida por RLS).
- Commits frecuentes por task; conventional commits en español o inglés consistentes.

### Review Focus

1. Redondeo de comisiones percent (ej. 199.99 × 15%) — test en función pura.
2. Transiciones inválidas de pedido (delivered→pending, cancel tras delivered) — test de `canTransition`/`ORDER_TRANSITIONS`.
3. Producto borrado después de pedido — el item conserva snapshot (test de mapeo).
4. Upload de >6 imágenes o archivo no-imagen — validación antes de subir.
5. Dashboard con rango de fechas en bordes (gasto el primer/último día) — test inclusivo.

---

### Task 1: Scaffold + Supabase + Auth + Shell

**Files:**
- Create: proyecto Angular en `C:\Users\DanysDev\projects\gestor-ventas` vía `npx @angular/cli@latest new gestor-ventas --routing --style=scss --ssr=false --strict` (Angular 22; si el CLI pregunta por unit tests, aceptar default)
- Create: `src/app/core/supabase.client.ts`, `src/app/core/auth.service.ts`, `src/app/core/auth.guard.ts`
- Create: `src/app/features/auth/login/login.component.ts` (+html/scss/spec)
- Create: `src/app/features/shell/shell.component.ts` (+html/scss) — `mat-sidenav` con nav: Productos, Proveedores, Pedidos, Finanzas; toolbar con email + logout
- Create: `src/environments/environment.ts`, `src/environments/environment.development.ts`
- Create: `supabase/migrations/0001_init.sql` (schema completo, ver abajo)
- Modify: `src/app/app.routes.ts`, `src/app/app.config.ts` (provideHttpClient, provideAnimationsAsync, provideNativeDateAdapter)

**Interfaces:**
- Produces:
  - `export const supabase: SupabaseClient` en `core/supabase.client.ts` (creado con `environment.supabaseUrl`, `environment.supabaseAnonKey`)
  - `AuthService`: `user$: Observable<User | null>`, `session$`, `signIn(email: string, password: string): Promise<void>`, `signOut(): Promise<void>`
  - `authGuard: CanActivateFn` — redirige a `/login` sin sesión; `/login` redirige a `/` con sesión
  - Rutas: `/login`, shell protegido con hijos `/products`, `/suppliers`, `/orders`, `/finance` (componentes placeholder "Próximamente" por ahora)

**Schema SQL (contenido de `0001_init.sql`):**

```sql
create extension if not exists pgcrypto;

create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_name text, phone text, email text, notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create trigger suppliers_updated_at before update on suppliers for each row execute function set_updated_at();

create table products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  name text not null,
  description text,
  images text[] not null default '{}',
  price numeric(12,2) not null check (price >= 0),
  supplier_id uuid references suppliers(id),
  supplier_cost numeric(12,2) check (supplier_cost >= 0),
  commission_type text not null default 'percent' check (commission_type in ('percent','fixed')),
  commission_value numeric(12,2) not null default 0 check (commission_value >= 0),
  stock integer check (stock >= 0),
  status text not null default 'draft' check (status in ('draft','published','paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create trigger products_updated_at before update on products for each row execute function set_updated_at();
create index products_supplier_idx on products(supplier_id);
create index products_status_idx on products(status);

create table channels (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create trigger channels_updated_at before update on channels for each row execute function set_updated_at();

create table product_channels (
  product_id uuid not null references products(id) on delete cascade,
  channel_id uuid not null references channels(id) on delete cascade,
  primary key (product_id, channel_id)
);

create table customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text, email text, address text, notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create trigger customers_updated_at before update on customers for each row execute function set_updated_at();

create table orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references customers(id),
  customer_name text not null,          -- snapshot por si el cliente se borra
  channel_id uuid references channels(id),
  status text not null default 'pending' check (status in ('pending','sent_to_supplier','shipped','delivered','cancelled','returned')),
  notes text,
  subtotal numeric(12,2) not null default 0,
  commission_total numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger orders_updated_at before update on orders for each row execute function set_updated_at();
create index orders_status_idx on orders(status);
create index orders_created_idx on orders(created_at desc);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid references products(id),
  product_name text not null,           -- snapshot
  unit_price numeric(12,2) not null,
  quantity integer not null check (quantity > 0),
  commission_amount numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);
create index order_items_order_idx on order_items(order_id);

create table commissions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  order_item_id uuid references order_items(id) on delete cascade,
  amount numeric(12,2) not null,
  status text not null default 'pending' check (status in ('pending','settled')),
  settled_at timestamptz,
  created_at timestamptz not null default now()
);
create index commissions_status_idx on commissions(status);
create index commissions_order_idx on commissions(order_id);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  amount numeric(12,2) not null check (amount > 0),
  description text,
  expense_date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create trigger expenses_updated_at before update on expenses for each row execute function set_updated_at();

-- RLS: usuario único autenticado
alter table suppliers enable row level security;
alter table products enable row level security;
alter table channels enable row level security;
alter table product_channels enable row level security;
alter table customers enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table commissions enable row level security;
alter table expenses enable row level security;

do $$
declare t text;
begin
  foreach t in array array['suppliers','products','channels','product_channels','customers','orders','order_items','commissions','expenses'] loop
    execute format('create policy owner_all on %I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- Storage: bucket privado para imágenes de producto
insert into storage.buckets (id, name, public) values ('product-images', 'product-images', false);
create policy product_images_owner on storage.objects for all to authenticated
  using (bucket_id = 'product-images') with check (bucket_id = 'product-images');
```

- [ ] **Step 1:** Crear proyecto Angular + instalar `@angular/material @angular/cdk @supabase/supabase-js`. Aplicar tema Material (elegir preset, ej.azure/blue o custom con colores propios — decisión visual va en Task 8 con hallmark).
- [ ] **Step 2:** Escribir `0001_init.sql`, aplicar en el proyecto Supabase del usuario (dashboard SQL editor). **El usuario debe crear el proyecto Supabase y pasar `supabaseUrl`/`supabaseAnonKey`** — va en `environment.ts`.
- [ ] **Step 3:** Implementar `supabase.client.ts`, `AuthService`, `authGuard`, login component (reactive form: email+password, errores de Supabase mostrados), shell con sidenav + logout. Rutas placeholder para las 4 secciones.
- [ ] **Step 4:** `npx ng build` sin errores; `npx ng test` si el runner configurado funciona (si Karma falla en Windows, verificar con `ng test --watch=false` o cambiar a builder vitest — documentar). Prueba manual: login real contra Supabase, logout, guarda de rutas.
- [ ] **Step 5:** Commit `feat: scaffold app con auth y shell`.

### Task 2: Proveedores (CRUD patrón base)

**Files:**
- Create: `src/app/core/models/supplier.model.ts` — `Supplier { id, name, contactName?, phone?, email?, notes?, createdAt, updatedAt }`
- Create: `src/app/features/suppliers/supplier.service.ts` — `list()`, `get(id)`, `create(data: SupplierInput)`, `update(id, data)`, `remove(id)` (soft delete `deleted_at = now()`)
- Create: `src/app/features/suppliers/suppliers.component.ts` (+html/scss/spec) — tabla Material con buscador, botón "Nuevo", acciones editar/desactivar
- Create: `src/app/features/suppliers/supplier-form-dialog.component.ts` — `MatDialog` con form reactivo
- Modify: `src/app/app.routes.ts` — `/suppliers` → SuppliersComponent

**Interfaces:**
- Produces:
  - `SupplierService` con firma anterior; `Supplier`, `SupplierInput` (sin id/timestamps)
  - Patrón de formulario en `MatDialog` + `MAT_DIALOG_DATA`/`MatDialogRef` que reusan Tasks 3–7
  - `formatDate`/helpers en `src/app/core/format.ts` si se necesitan

- [ ] **Step 1:** Modelo + servicio con tests unitarios del mapeo snake_case↔camelCase (funión pura `mapSupplier(row)`).
- [ ] **Step 2:** `ng test` verde.
- [ ] **Step 3:** Componente lista + diálogo form (nombre requerido; resto opcional). Tabla muestra nombre, contacto, teléfono, email.
- [ ] **Step 4:** Verificación manual: crear/editar/desactivar proveedor; recargar persiste.
- [ ] **Step 5:** Commit `feat: CRUD de proveedores`.

### Task 3: Productos (CRUD + imágenes + comisión)

**Files:**
- Create: `src/app/core/models/product.model.ts` — `Product`, `ProductInput`, `ProductStatus = 'draft'|'published'|'paused'`, `CommissionType = 'percent'|'fixed'`
- Create: `src/app/features/products/product.service.ts` — CRUD + `uploadImages(productId, files: File[])` (máx 6, valida tipo imagen, sube a `product-images/<productId>/<uuid>.<ext>`, guarda paths en `products.images`) + `imageUrls(product): Promise<string[]>` (signed URLs, `createSignedUrls`)
- Create: `src/app/features/products/products.component.ts` — tabla con thumbnail, sku, nombre, precio, comisión, estado (chip), proveedor
- Create: `src/app/features/products/product-form-dialog.component.ts` — formulario completo: sku, nombre, descripción, precio, proveedor (select), costo proveedor, tipo comisión (toggle percent/fijo), valor comisión, stock, estado, canales (checkboxes), selector de imágenes (preview, máx 6)
- Create: `src/app/features/products/product-detail.component.ts` — vista detalle con galería y datos
- Create: `src/app/features/catalog/channels.service.ts` + `channels-form-dialog` — CRUD mínimo de canales (necesario para checkboxes de producto)
- Modify: `app.routes.ts` — `/products`, `/products/:id`; `/channels` puede vivir dentro del form o como sección admin simple

**Interfaces:**
- Consumes: `SupplierService.list()` para el select de proveedor.
- Produces:
  - `ProductService`, `Product`, `ProductInput` — `ProductInput` incluye `channelIds: string[]`; el servicio sincroniza la tabla `product_channels` (delete + insert) en create/update
  - `ChannelsService.list()` → `Channel[]` (`{id,name,notes,active}`)

- [ ] **Step 1:** Modelos + `product.service.ts` con mapeo y `commissionLabel(product): string` (pura, testeada: "15%" / "$5").
- [ ] **Step 2:** Tests de validación: >6 imágenes rechazado; archivo no imagen rechazado; comisión negativa rechazada.
- [ ] **Step 3:** UI lista + form + detalle con galería (signed URLs).
- [ ] **Step 4:** Verificación manual: crear producto con imágenes, publicar/pausar, editar, verificar que imágenes persisten y signed URLs cargan.
- [ ] **Step 5:** Commit `feat: CRUD de productos con imágenes y comisiones`.

### Task 4: Clientes (CRUD ligero)

**Files:**
- Create: `src/app/core/models/customer.model.ts` — `Customer`, `CustomerInput`
- Create: `src/app/features/customers/customer.service.ts` — CRUD + soft delete
- Create: `src/app/features/customers/customers.component.ts` — tabla + diálogo form (nombre requerido; teléfono, email, dirección, notas opcionales)
- Modify: `app.routes.ts` — `/customers` (nav item "Clientes")

**Interfaces:**
- Produces: `CustomerService` (mismo patrón), `Customer`, `CustomerInput`

- [ ] **Steps:** servicio+modelo con test de mapeo → `ng test` → UI lista+form → verificación manual → commit `feat: CRUD de clientes`.

### Task 5: Pedidos (núcleo)

**Files:**
- Create: `src/app/core/models/order.model.ts` — `Order`, `OrderItem`, `OrderStatus`, `OrderInput`, `OrderItemInput`
- Create: `src/app/core/order-state.ts` — `ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]>`, `canTransition(from, to): boolean`, `ORDER_STATUS_LABELS: Record<OrderStatus,string>` (labels en español: Pendiente, Enviado a proveedor, Enviado, Entregado, Cancelado, Devuelto)
- Create: `src/app/features/orders/order.service.ts` — `list(filters?)`, `get(id)` (con items), `create(input)`, `updateStatus(id, status)`, `addItem`, `updateItem`, `removeItem`; recálculo de `subtotal`/`commission_total`/`total` en cada mutación de items
- Create: `src/app/features/orders/orders.component.ts` — tabla: #, cliente, canal, estado (chip), total, fecha; filtro por estado; botón nuevo
- Create: `src/app/features/orders/order-form-dialog.component.ts` — form: cliente (select o nombre libre → `customer_name` snapshot + `customer_id` opcional), canal, notas; items editor: select producto (autocompleta precio snapshot), cantidad, precio editable, muestra comisión calculada por línea
- Create: `src/app/features/orders/order-detail.component.ts` — detalle con items, historial de estado, acciones de transición (solo las válidas), cancelar/devolver

**Interfaces:**
- Consumes: `ProductService.list()` (para select de items, incluye `price`, `commission_*`), `CustomerService`, `ChannelsService`, `AuthService` no necesario.
- Produces:
  - `ORDER_TRANSITIONS`, `canTransition`, `ORDER_STATUS_LABELS` (reusa Task 6)
  - `calculateLineCommission(product: {commissionType, commissionValue}, unitPrice, qty): number` — **funión pura en `src/app/core/commission.ts`**, testeada
  - `OrderService.create()` inserta order + items + commissions en secuencia (Supabase sin transacciones multi-statement desde cliente: insertar order → items → commissions; si falla a mitad, log y revisar — documentar limitación)
  - Al actualizar/borrar un `order_item`, su fila en `commissions` se actualiza/elimina en cascada (`order_item_id ... on delete cascade`); al editar cantidad/precio del item se recalcula `commission_amount` y se actualiza la comisión solo si `status='pending'` (una comisión `settled` no se toca — decisión: liquidado es histórico)

- [ ] **Step 1:** `commission.ts` + `order-state.ts` con tests: percent/fixed/redondeo; todas las transiciones válidas e inválidas (incl. cancel desde pending/sent_to_supplier/shipped; NO desde delivered; returned solo desde shipped/delivered).
- [ ] **Step 2:** `ng test` verde.
- [ ] **Step 3:** Servicio de pedidos con recálculo de totales.
- [ ] **Step 4:** UI lista + form con editor de items + detalle con transiciones.
- [ ] **Step 5:** Verificación manual: crear pedido con 2 items, transicionar estados, verificar totales y que acciones inválidas no aparecen.
- [ ] **Step 6:** Commit `feat: módulo de pedidos con estados`.

### Task 6: Comisiones (generación + liquidación)

**Files:**
- Create: `src/app/core/models/commission.model.ts` — `Commission { id, orderId, orderItemId?, amount, status: 'pending'|'settled', settledAt?, createdAt }`
- Create: `src/app/features/commissions/commission.service.ts` — `list({status?, from?, to?})` (join orders, excluir `cancelled`/`returned`), `settle(ids: string[])`, `unsettle(ids: string[])`
- Create: `src/app/features/commissions/commissions.component.ts` — tabla: pedido, ítem/producto, monto, estado, fecha; filtros por estado y rango; acciones "Marcar cobrada" / "Desmarcar"; botón "Marcar seleccionadas como cobradas"
- Modify: `app.routes.ts` + shell nav — `/commissions` "Comisiones"

**Interfaces:**
- Consumes: `OrderService` (los items ya llevan `commission_amount` snapshot); commissions se insertan en Task 5 al crear items.
- Produces: `CommissionService.list/settle/unsettle`

- [ ] **Step 1:** Servicio con query que excluye órdenes `cancelled`/`returned` (test del filtro si es función pura; si es query, verificación manual).
- [ ] **Step 2:** UI tabla + acciones de liquidación manual.
- [ ] **Step 3:** Verificación manual: pedido delivered genera comisión pending; marcar settled persiste; pedido cancelled no suma en pendientes.
- [ ] **Step 4:** Commit `feat: comisiones con liquidación manual`.

### Task 7: Finanzas (gastos + dashboard)

**Files:**
- Create: `src/app/core/models/expense.model.ts` — `Expense`, `ExpenseInput`
- Create: `src/app/features/expenses/expense.service.ts` — CRUD + soft delete
- Create: `src/app/features/expenses/expenses.component.ts` — tabla + diálogo form (categoría select libre: Compra, Envío, Publicidad, Otro; monto, fecha, descripción)
- Create: `src/app/features/finance/finance.service.ts` — `summary(from: Date, to: Date): Promise<FinanceSummary>` donde `FinanceSummary { commissionsCollected, commissionsPending, expenses, net }`; `movements(from, to)` lista unificada (comisiones cobradas +, comisiones pendientes (informativo), gastos −)
- Create: `src/app/features/finance/finance.component.ts` — dashboard: date-range picker (default mes actual), 4 tarjetas de métricas, tabla de movimientos
- Modify: `app.routes.ts` + nav — `/expenses` (o dentro de Finanzas como tab), `/finance` "Finanzas"

**Interfaces:**
- Produces: `FinanceService.summary/movements`, `FinanceSummary`

- [ ] **Step 1:** `finance.service.ts` — queries: comisiones settled en rango (join orders excluyendo cancelled/returned), comisiones pending (todas, informativo), gastos en rango (`expense_date` inclusivo en bordes).
- [ ] **Step 2:** Test unitario del cálculo de `net`/`summary` si se extrae a función pura.
- [ ] **Step 3:** UI dashboard + CRUD gastos.
- [ ] **Step 4:** Verificación manual: crear gasto, verificar que aparece en dashboard y neto calcula.
- [ ] **Step 5:** Commit `feat: gastos y dashboard financiero`.

### Task 8: Polish visual + Deploy Cloudflare Pages

**Files:**
- Modify: tema Material custom (colores de marca), shell, login — invocar skill `modern-web-guidance` antes de tocar CSS/HTML cliente y `hallmark` para dirección visual; que no parezca admin genérico.
- Create: `public/_redirects` con `/* /index.html 200`
- Create/Modify: `docs/deploy.md` — pasos Cloudflare Pages (connect Git, build `ng build`, output `dist/<app>/browser`, env vars si aplica), o GitHub Action con `cloudflare/wrangler-action`
- Modify: `README.md` — setup local, variables de entorno, link al doc ODD

- [ ] **Step 1:** Pasada de diseño con hallmark + modern-web-guidance en login, shell, tablas, diálogos.
- [ ] **Step 2:** `_redirects` + build de producción verificado (`ng build` output correcto).
- [ ] **Step 3:** Deploy real a Cloudflare Pages (requiere que el usuario conecte el repo o dé credenciales wrangler — coordinar).
- [ ] **Step 4:** `npx expo lint`? No — `npx ng lint`/`tsc` según config; build final limpio.
- [ ] **Step 5:** Commit `chore: polish UI y configuración de deploy`.

---

## Log

L1. Solicitud original: sistema SaaS web + APK móvil para gestionar negocio de
    ventas por comisión; stacks Angular/Material/Supabase y Angular Native;
    offline en móvil; finanzas incluidas; dos repos; Cloudflare Pages;
    proyecto `gestor-ventas` fuera de life-os.

L2. Correcciones del usuario: Angular Native sí existe (ng-native.com);
    usuario único (sin multi-tenant ni race conditions); sin Tailwind;
    el SaaS NO genera ventas — es control del negocio de intermediación.

L3. Builder check + decisiones finales: stack móvil = ng-native (alpha,
    sobre Expo; alternativa NativeScript+Angular descartada por toolchain
    ajeno al ecosistema del usuario); comisiones con liquidación manual;
    estados de pedido con `cancelled` (hasta antes de delivered) y
    `returned`; defaults de dashboard/imágenes/sync definidos arriba.
