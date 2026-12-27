# Feature: Productos mayoristas

**Status:** Aprobado por el usuario (2026-12-26) en modo de ejecución nativo. En ejecución (ver ledger); sin migración aplicada ni deploy.
**Route:** SDD Critical (migración de esquema en Supabase producción + cambios en producción).
**Risk:** alto — tablas nuevas, `commissions` pasa a ser multi-origen/multimoneda, `expenses` gana moneda, cálculo de dinero y comisiones, validación de clientes MIPYME.
**Rollback:**
- App: redeploy del build anterior (`f7c0849`) en Cloudflare Pages.
- BD: `0004_wholesale.sql` es aditiva (tablas nuevas + columnas nuevas + `commissions.order_id` nullable + `amount` ampliado a `numeric(14,2)`). El down destructivo (solo si el usuario lo autoriza y exportando antes las tablas nuevas) está al final de la sección «Modelo de datos».
- No aplicar la migración ni desplegar sin autorización explícita del usuario (Gate G1/G2).

## Contexto

Dos proveedores nuevos venden al por mayor con precios por volumen; otro proveedor vende contenedores de importación solo a clientes MIPYME con permiso de importación. Se necesita una sección propia (Opción A, elegida por el usuario) con catálogo de ofertas y ventas/reservas propias, sin tocar el flujo de `Productos`/`Pedidos` actuales, cuyas comisiones conviven en Comisiones y Finanzas.

## Decisiones tomadas (con el usuario)

- **Opción A:** sección propia «Productos mayoristas» con catálogo, ventas mayoristas normales y reservas de importación. Pedidos actuales sigue solo para productos normales.
- **Catálogo:** ofertas de dos tipos (`normal` e `import`), con proveedor, nombre, descripción, imágenes (hasta 6, bucket privado `product-images`), notas y estado activa/pausada. Soft delete como el resto de catálogos.
- **Precios (oferta normal):** empaque (`caja`, `paca`, `IBC`, `isotanque`…), unidades base por empaque (unidades/litros), unidad base (`unidad`, `litro`), escalones de precio `[desde–hasta]` en empaques → precio **por unidad base** en USD y/o CUP (sin conversión). El mínimo de compra es el inicio del primer escalón. El escalón alcanzado se aplica a **todas** las unidades base. Ej.: Pepsi 50–100 cajas → 0.80 USD/unidad; 101+ → 0.75 USD/unidad (equivale a «más de 100 cajas»).
- **Comisiones:**
  - `percent`: % sobre el subtotal de la línea, en la moneda de la venta.
  - `per_unit`: monto fijo por **artículo/unidad base** o por **empaque** (base configurable en la oferta), en la moneda propia de la comisión. Ej. artículo: 500 × 24 = 12,000 por caja; empaque: 500 × 30 = 15,000.
  - `fixed_min_purchase`: escalones por rango de cantidad en empaques con `block_size` y monto fijo por cada bloque completo; moneda propia. Ej.: 50–199 → 5,000 CUP por bloque de 50; 200+ → 20,000 CUP por bloque de 200. 50→5,000; 100→10,000; 150→15,000; 200→20,000; 250→20,000; 400→40,000; 450→40,000 (2 bloques de 200).
  - `fixed_per_container`: monto fijo por contenedor (solo ofertas de importación), moneda propia.
- **Venta mayorista normal:** cliente de lista o nombre libre, canal opcional, **moneda de pago elegida (USD/CUP)**, notas; ítems de ofertas de distintos proveedores; cantidad en empaques; mínimo validado por producto; estados y transiciones iguales a pedidos actuales (`pending → sent_to_supplier → shipped → delivered`, más `cancelled`/`returned`).
- **Importación:** oferta con precio único por contenedor en USD y/o CUP y comisión fija por contenedor; sin cupo/stock. Reserva de uno o varios contenedores completos para un solo cliente MIPYME **con permiso de importación** (campos nuevos en Clientes). Total = precio × contenedores; reserva 10%, saldo 90%, cada uno pendiente o pagado con fecha. Estados `reserved → in_transit → arrived → delivered`; cancelable **solo** en `reserved`. Comisión fija × contenedores pendiente al reservar, liquidación manual.
- **Comisiones/Finanzas:** todas las comisiones (normales, mayoristas, importación) en Comisiones con origen y moneda; liquidación manual; alimentan Finanzas; **totales separados USD/CUP, sin convertir**.
- **Supuestos a confirmar con la aprobación de este documento:**
  1. Las ventas mayoristas no se editan ítem por ítem tras crearse (si hay error, se cancela y se crea otra); el detalle solo permite transiciones de estado.
  2. **Confirmado por el usuario (2026-12-26):** el teléfono escrito para nombre libre en pedidos/ventas **sí se guarda** (`orders.customer_phone` añadida en `0005_scammers.sql`; `wholesale_orders.customer_phone` en `0004_wholesale.sql`) y se usa también para comprobar Estafadores. En reservas de importación el cliente siempre sale de la lista (no hay teléfono libre).
  3. Los gastos existentes pasan a moneda USD por defecto; el formulario de gasto (oculto en UI) gana selector de moneda para que Finanzas cuadre por moneda.

## Specs

### S1. Catálogo de ofertas mayoristas
- CRUD de ofertas con proveedor (obligatorio), tipo, nombre, descripción, imágenes (máx. 6, solo imágenes), notas y estado activa/pausada.
- Oferta normal: empaque, unidades base por empaque, unidad base, escalones de precio y configuración de comisión (`percent`, `per_unit` o `fixed_min_purchase`).
- Oferta de importación: precio por contenedor USD y/o CUP, comisión `fixed_per_container` (monto + moneda).
- Validación pura (`validateOfferInput`) antes de guardar: sin huecos en escalones, último escalón abierto, al menos un precio por escalón, configuración de comisión coherente con el tipo.
- Pausar/reactivar y eliminar (soft delete). Ofertas pausadas o eliminadas no aparecen en selectores de ventas nuevas; las ventas ya creadas conservan snapshots.
- El tipo de una oferta no se puede cambiar tras crearla.
- **Aceptación:** no se guarda una oferta con escalones con huecos, sin precio en ningún escalón, `fixed_min_purchase` sin escalones o empezando distinto de la compra mínima, importación sin precio o con comisión distinta de `fixed_per_container`; las imágenes se suben al bucket privado y se muestran por signed URLs.

### S2. Cálculo de precios y comisiones (funciones puras)
- `computeWholesaleLine(offer, quantityPackages, currency)` devuelve `{ unitBasePrice, unitsTotal, subtotal, commissionAmount, commissionCurrency }`.
- `computeImportReservation(offer, containers, currency)` devuelve `{ unitPrice, total, reserveAmount, balanceAmount, commissionAmount, commissionCurrency }`.
- `percent` usa la moneda de la venta; las comisiones fijas usan `commissionCurrency` de la oferta; nunca se convierten monedas.
- Todo el dinero se redondea a 2 decimales con `roundMoney`.
- **Aceptación (valores fijados en tests):**
  - Escalones 50–100: 0.80 USD / 200 CUP; 101+: 0.75 USD / 190 CUP; caja de 24; 5%:
    - 49 cajas → error (mínimo 50 cajas).
    - 50 cajas USD → precio 0.80, unidades 1,200, subtotal 960.00, comisión 48.00 USD.
    - 100 cajas USD → subtotal 1,920.00, comisión 96.00 USD.
    - 101 cajas USD → precio 0.75, unidades 2,424, subtotal 1,818.00, comisión 90.90 USD.
    - 50 cajas CUP → subtotal 240,000.00 CUP, comisión 12,000.00 CUP.
    - Moneda sin precio en el escalón → error «La oferta no tiene precio en CUP/USD».
  - `per_unit` base artículo, 500 CUP/unidad, caja 24, 30 cajas → 360,000.00 CUP (aunque la venta sea en USD).
  - `per_unit` base empaque, 500 CUP/empaque, 30 cajas → 15,000.00 CUP.
  - `fixed_min_purchase` (50–199, bloque 50, 5,000; 200+, bloque 200, 20,000; CUP): 50→5,000; 100→10,000; 150→15,000; 199→15,000; 200→20,000; 250→20,000; 400→40,000; 450→40,000.
  - Importación: 50,000 USD × 2 contenedores → total 100,000.00, reserva 10,000.00, saldo 90,000.00; comisión fija 500 USD/contenedor → 1,000.00 USD.
  - Redondeo importación: 33.33 × 3 = 99.99 → reserva 10.00 (10% redondeado), saldo 89.99; reserva + saldo = total exacto.

### S3. Venta mayorista normal
- Lista con filtro por estado (todos + estados de pedido), botón «Nueva venta»; detalle con ítems, totales y acciones de transición.
- Formulario: cliente de lista o nombre libre (con teléfono opcional `customerPhone`, que **se persiste** en `wholesale_orders.customer_phone`), canal opcional, moneda de pago (USD/CUP), notas e ítems (oferta activa normal + cantidad en empaques enteros ≥ 1).
- Detalle: muestra el teléfono del cliente si existe (`customerPhone`).
- Cada ítem muestra en vivo precio por unidad base aplicado, unidades totales, subtotal y comisión (monto + moneda), o el error de validación (mínimo, moneda sin precio). Se permiten ofertas de proveedores distintos en la misma venta.
- Al guardar, `WholesaleOrderService.create` recalcula desde las ofertas en BD (no confía en precios del cliente), valida oferta activa/normal, inserta venta (`pending`, con `customer_phone` recortado o `null`) → ítems con snapshots (oferta, proveedor, empaque, unidades, precio, subtotal, comisión y moneda de comisión) → una fila `commissions` (`source='wholesale'`, `status='pending'`, moneda de la comisión) por ítem. Subtotal = total = suma de subtotales en moneda de venta.
- Estados con `canTransition`/`ORDER_TRANSITIONS` y etiquetas `ORDER_STATUS_LABELS`; cancelar/devolver pide confirmación (`confirmAction`). Igual que pedidos: las comisiones de ventas `cancelled`/`returned` existen pero se excluyen de listados y sumas.
- **Aceptación:** venta con 2 ofertas de proveedores distintos y comisiones en monedas distintas se guarda con subtotal en moneda de venta y comisiones por su moneda; no se puede crear con cantidad menor al mínimo; transición `delivered → pending` rechazada.

### S4. Oferta y reserva de importación
- Clientes: nuevos campos `isMipyme`, `hasImportPermit`, `importPermitNumber` (opcional). Formulario de cliente con casillas «MIPYME», «Permiso de importación» y nº opcional. `isCustomerImportEligible(c) = c.isMipyme && c.hasImportPermit`.
- Formulario de reserva: selector solo con clientes elegibles; si no hay ninguno, mensaje explicativo; oferta activa de importación; moneda de pago; contenedores enteros ≥ 1; vista previa de precio/contenedor, total, reserva 10%, saldo 90%, comisión fija × contenedores (monto + moneda).
- `ImportReservationService.create` revalida en BD cliente elegible y oferta activa de importación; calcula con `computeImportReservation`; inserta reserva (`reserved`, snapshot de cliente/oferta/precio/montos) y comisión (`source='import'`, `status='pending'`, moneda de la oferta) en secuencia.
- Estados y transiciones: `reserved → in_transit | cancelled`; `in_transit → arrived`; `arrived → delivered`; `delivered`/`cancelled` terminales. Cancelar solo desde `reserved`; si la comisión está `settled`, la cancelación se rechaza con mensaje claro (primero desmarcar la comisión).
- 10% y 90%: cada uno guarda fecha de pago (`reserve_paid_at` / `balance_paid_at`, `date`); `null` = pendiente. En el detalle: si está pendiente, selector de fecha (por defecto hoy) + «Marcar pagado»; si está pagado, muestra fecha + «Marcar pendiente».
- Comisión de reserva cancelada: la fila permanece pero se excluye de Comisiones y Finanzas por estado `cancelled` de la reserva.
- **Aceptación:** no se puede reservar para cliente no elegible ni oferta no importación/pausada; reserva con 2 contenedores guarda 10%/90% y comisión fija × 2; `in_transit → cancelled` rechazado; cancelar en `reserved` con comisión cobrada rechazado; tras `in_transit` el botón cancelar no aparece.

### S5. Comisiones multi-origen y multimoneda
- `commissions` admite `source` (`order`|`wholesale`|`import`), `currency` (`USD`|`CUP`) y referencias opcionales a venta mayorista/ítem mayorista/reserva; `order_id` pasa a nullable. Restricción: `order_id`/`wholesale_order_id`/`import_reservation_id` es exactamente la correspondiente al `source` (`wholesale_order_item_id` es opcional para comisiones mayoristas).
- `CommissionService.list` lista todos los orígenes excluyendo pedidos/ventas `cancelled`/`returned` y reservas `cancelled`; filtros existentes de estado y fecha se mantienen. `settle`/`unsettle` funcionan para todos los orígenes.
- Pantalla Comisiones: columnas Origen (`Pedido`/`Mayorista`/`Importación`), Referencia (enlace a `/orders/:id`, `/wholesale/sales/:id` o `/wholesale/imports/:id`), Cliente, Ítem/Oferta, Monto (formateado con moneda), Estado negocio, Estado comisión, Fecha, Acciones. Totales del listado filtrado separados por moneda y estado: Pendientes USD/CUP y Cobradas USD/CUP.
- `formatMoney(amount, currency)` → `USD 1,234.50` / `CUP 1,234.50` (negativos `-USD 1,234.50`).
- **Aceptación:** comisiones de los tres orígenes aparecen mezcladas con su origen y moneda; una reserva cancelada en `reserved` desaparece de la lista; los totales nunca mezclan USD con CUP.

### S6. Finanzas multimoneda
- `expenses.currency` (`USD`|`CUP`, default `'USD'`) y `ExpenseInput.currency`; gastos existentes quedan en USD.
- `FinanceSummary` pasa a totales por moneda: `{ USD: CurrencyTotals; CUP: CurrencyTotals }` con `commissionsCollected`, `commissionsPending`, `expenses`, `net` (pendientes no cuentan en neto).
- `FinanceMovement` incluye `currency`; etiquetas de movimientos de comisión indican origen y cliente.
- `FinanceService` reutiliza `CommissionService.list` (ya excluye orígenes no cobrables) y filtra en memoria por `settled_at` (cobradas) o `created_at` (pendientes) dentro del rango, y gastos por `expense_date`; agrupa por moneda.
- Pantalla Finanzas: tarjetas separadas USD y CUP (Cobradas, Pendientes, Gastos, Neto); tabla de movimientos con columna Moneda y montos con signo y código de moneda.
- **Aceptación:** comisión cobrada USD + comisión cobrada CUP + gasto CUP → neto USD y neto CUP independientes; gasto legado sin moneda cuenta en USD; comisión de reserva cancelada no suma en ninguna moneda.

### S7. Clientes (MIPYME / permiso de importación)
- Modelo, mapeo y formulario de clientes con `isMipyme`, `hasImportPermit`, `importPermitNumber` (nº opcional; se guarda vacío si el permiso no está marcado).
- **Aceptación:** crear/editar cliente persiste los tres campos; `mapCustomer` devuelve booleanos `false` por defecto si faltan.

### S8. Navegación y rutas
- Rutas nuevas dentro del shell protegido: `/wholesale` (pestañas Catálogo / Ventas mayoristas / Importaciones), `/wholesale/sales/:id`, `/wholesale/imports/:id`.
- Nav lateral: «Mayoristas» (`/wholesale`, icono `warehouse`) después de Pedidos. La entrada «Estafadores» se añade en `odd/tasks/estafadores.md`.
- **Aceptación:** las rutas cargan con `authGuard`, el sidebar muestra el icono `warehouse` (import `Warehouse` + `@case ('warehouse')` en `shell.component.html`) y el enlace queda activo.

## Modelo de datos — `supabase/migrations/0004_wholesale.sql`

Re-ejecutable (estilo `0003_auto_sku.sql`): `create table if not exists`, `drop trigger if exists`, `drop policy if exists`, `add column if not exists`, `drop constraint if exists` + `add constraint`. RLS `owner_all` para `authenticated` y grants explícitos DML a `authenticated` (sin acceso para `anon`). Imágenes mayoristas: bucket existente `product-images` (la política `product_images_owner` ya cubre cualquier path del bucket) con prefijo `wholesale/{offerId}/`.

```sql
-- 1) Clientes: elegibilidad de importación
alter table public.customers add column if not exists is_mipyme boolean not null default false;
alter table public.customers add column if not exists has_import_permit boolean not null default false;
alter table public.customers add column if not exists import_permit_number text;

-- 2) Gastos: moneda (existentes = USD)
alter table public.expenses add column if not exists currency text not null default 'USD';
alter table public.expenses drop constraint if exists expenses_currency_check;
alter table public.expenses add constraint expenses_currency_check check (currency in ('USD','CUP'));

-- 3) Ofertas mayoristas
create table if not exists public.wholesale_offers (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id),
  kind text not null,
  name text not null,
  description text,
  images text[] not null default '{}',
  notes text,
  status text not null default 'active',
  -- normal
  package_unit text,
  units_per_package integer,
  base_unit text,
  -- import
  container_price_usd numeric(14,2),
  container_price_cup numeric(14,2),
  -- comisión
  commission_type text not null,
  commission_percent numeric(5,2),
  commission_unit_basis text,
  commission_fixed_amount numeric(14,2),
  commission_currency text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint wholesale_offers_kind_check check (kind in ('normal','import')),
  constraint wholesale_offers_status_check check (status in ('active','paused')),
  constraint wholesale_offers_commission_type_check
    check (commission_type in ('percent','per_unit','fixed_min_purchase','fixed_per_container')),
  constraint wholesale_offers_units_check check (units_per_package is null or units_per_package > 0),
  constraint wholesale_offers_container_price_usd_check check (container_price_usd is null or container_price_usd >= 0),
  constraint wholesale_offers_container_price_cup_check check (container_price_cup is null or container_price_cup >= 0),
  constraint wholesale_offers_percent_check check (commission_percent is null or (commission_percent >= 0 and commission_percent <= 100)),
  constraint wholesale_offers_unit_basis_check check (commission_unit_basis is null or commission_unit_basis in ('article','package')),
  constraint wholesale_offers_fixed_check check (commission_fixed_amount is null or commission_fixed_amount >= 0),
  constraint wholesale_offers_currency_check check (commission_currency is null or commission_currency in ('USD','CUP')),
  constraint wholesale_offers_kind_config_check check (
    (kind = 'normal'
      and package_unit is not null and btrim(package_unit) <> ''
      and units_per_package is not null
      and base_unit is not null and btrim(base_unit) <> ''
      and commission_type in ('percent','per_unit','fixed_min_purchase')
      and container_price_usd is null and container_price_cup is null)
    or
    (kind = 'import'
      and package_unit is null and units_per_package is null and base_unit is null
      and (container_price_usd is not null or container_price_cup is not null)
      and commission_type = 'fixed_per_container')
  ),
  constraint wholesale_offers_commission_config_check check (
    (commission_type = 'percent'
      and commission_percent is not null
      and commission_unit_basis is null and commission_fixed_amount is null and commission_currency is null)
    or (commission_type = 'per_unit'
      and commission_percent is null
      and commission_unit_basis is not null
      and commission_fixed_amount is not null and commission_currency is not null)
    or (commission_type = 'fixed_min_purchase'
      and commission_percent is null and commission_unit_basis is null
      and commission_fixed_amount is null and commission_currency is not null)
    or (commission_type = 'fixed_per_container'
      and commission_percent is null and commission_unit_basis is null
      and commission_fixed_amount is not null and commission_currency is not null)
  )
);
drop trigger if exists wholesale_offers_updated_at on public.wholesale_offers;
create trigger wholesale_offers_updated_at before update on public.wholesale_offers
  for each row execute function set_updated_at();
create index if not exists wholesale_offers_supplier_idx on public.wholesale_offers(supplier_id);
create index if not exists wholesale_offers_kind_idx on public.wholesale_offers(kind);
create index if not exists wholesale_offers_status_idx on public.wholesale_offers(status);

create table if not exists public.wholesale_price_tiers (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.wholesale_offers(id) on delete cascade,
  min_quantity integer not null check (min_quantity > 0),
  max_quantity integer check (max_quantity is null or max_quantity >= min_quantity),
  price_usd numeric(12,2) check (price_usd is null or price_usd >= 0),
  price_cup numeric(12,2) check (price_cup is null or price_cup >= 0),
  created_at timestamptz not null default now(),
  unique (offer_id, min_quantity),
  check (price_usd is not null or price_cup is not null)
);
create index if not exists wholesale_price_tiers_offer_idx on public.wholesale_price_tiers(offer_id);

create table if not exists public.wholesale_commission_tiers (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.wholesale_offers(id) on delete cascade,
  min_quantity integer not null check (min_quantity > 0),
  max_quantity integer check (max_quantity is null or max_quantity >= min_quantity),
  block_size integer not null check (block_size > 0),
  amount numeric(14,2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  unique (offer_id, min_quantity)
);
create index if not exists wholesale_commission_tiers_offer_idx on public.wholesale_commission_tiers(offer_id);

-- 4) Ventas mayoristas normales
create table if not exists public.wholesale_orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id),
  customer_name text not null,
  customer_phone text,
  channel_id uuid references public.channels(id),
  currency text not null,
  status text not null default 'pending',
  notes text,
  subtotal numeric(14,2) not null default 0 check (subtotal >= 0),
  total numeric(14,2) not null default 0 check (total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint wholesale_orders_currency_check check (currency in ('USD','CUP')),
  constraint wholesale_orders_status_check check (status in ('pending','sent_to_supplier','shipped','delivered','cancelled','returned'))
);
drop trigger if exists wholesale_orders_updated_at on public.wholesale_orders;
create trigger wholesale_orders_updated_at before update on public.wholesale_orders
  for each row execute function set_updated_at();
create index if not exists wholesale_orders_status_idx on public.wholesale_orders(status);
create index if not exists wholesale_orders_created_idx on public.wholesale_orders(created_at desc);

create table if not exists public.wholesale_order_items (
  id uuid primary key default gen_random_uuid(),
  wholesale_order_id uuid not null references public.wholesale_orders(id) on delete cascade,
  offer_id uuid references public.wholesale_offers(id),
  offer_name text not null,
  supplier_id uuid references public.suppliers(id),
  supplier_name text,
  package_unit text not null,
  units_per_package integer not null check (units_per_package > 0),
  base_unit text not null,
  quantity_packages integer not null check (quantity_packages > 0),
  unit_base_price numeric(12,2) not null check (unit_base_price >= 0),
  subtotal numeric(14,2) not null check (subtotal >= 0),
  commission_amount numeric(14,2) not null default 0 check (commission_amount >= 0),
  commission_currency text not null check (commission_currency in ('USD','CUP')),
  created_at timestamptz not null default now()
);
create index if not exists wholesale_order_items_order_idx on public.wholesale_order_items(wholesale_order_id);

-- 5) Reservas de importación
create table if not exists public.import_reservations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id),
  customer_name text not null,
  offer_id uuid references public.wholesale_offers(id),
  offer_name text not null,
  status text not null default 'reserved',
  currency text not null,
  containers integer not null check (containers > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  total numeric(14,2) not null constraint import_reservations_total_nonnegative_check check (total >= 0),
  reserve_amount numeric(14,2) not null check (reserve_amount >= 0),
  balance_amount numeric(14,2) not null check (balance_amount >= 0),
  reserve_paid_at date,
  balance_paid_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint import_reservations_currency_check check (currency in ('USD','CUP')),
  constraint import_reservations_status_check check (status in ('reserved','in_transit','arrived','delivered','cancelled')),
  constraint import_reservations_total_check check (total = unit_price * containers),
  constraint import_reservations_split_check check (reserve_amount + balance_amount = total)
);
drop trigger if exists import_reservations_updated_at on public.import_reservations;
create trigger import_reservations_updated_at before update on public.import_reservations
  for each row execute function set_updated_at();
create index if not exists import_reservations_status_idx on public.import_reservations(status);
create index if not exists import_reservations_created_idx on public.import_reservations(created_at desc);
create index if not exists import_reservations_customer_idx on public.import_reservations(customer_id);

-- 6) Comisiones multi-origen y multimoneda
alter table public.commissions alter column order_id drop not null;
alter table public.commissions alter column amount type numeric(14,2);
alter table public.commissions add column if not exists wholesale_order_id uuid references public.wholesale_orders(id) on delete cascade;
alter table public.commissions add column if not exists wholesale_order_item_id uuid references public.wholesale_order_items(id) on delete cascade;
alter table public.commissions add column if not exists import_reservation_id uuid references public.import_reservations(id) on delete cascade;
alter table public.commissions add column if not exists source text not null default 'order';
alter table public.commissions add column if not exists currency text not null default 'USD';
alter table public.commissions drop constraint if exists commissions_source_check;
alter table public.commissions add constraint commissions_source_check check (source in ('order','wholesale','import'));
alter table public.commissions drop constraint if exists commissions_currency_check;
alter table public.commissions add constraint commissions_currency_check check (currency in ('USD','CUP'));
alter table public.commissions drop constraint if exists commissions_source_ref_check;
alter table public.commissions add constraint commissions_source_ref_check check (
  (source = 'order' and order_id is not null and wholesale_order_id is null and import_reservation_id is null)
  or (source = 'wholesale' and order_id is null and wholesale_order_id is not null and import_reservation_id is null)
  or (source = 'import' and order_id is null and wholesale_order_id is null and import_reservation_id is not null)
);
create index if not exists commissions_wholesale_order_idx on public.commissions(wholesale_order_id);
create index if not exists commissions_import_reservation_idx on public.commissions(import_reservation_id);

-- 7) RLS + grants de las tablas nuevas (patrón 0001/0002)
alter table public.wholesale_offers enable row level security;
alter table public.wholesale_price_tiers enable row level security;
alter table public.wholesale_commission_tiers enable row level security;
alter table public.wholesale_orders enable row level security;
alter table public.wholesale_order_items enable row level security;
alter table public.import_reservations enable row level security;

drop policy if exists owner_all on public.wholesale_offers;
create policy owner_all on public.wholesale_offers for all to authenticated using (true) with check (true);
drop policy if exists owner_all on public.wholesale_price_tiers;
create policy owner_all on public.wholesale_price_tiers for all to authenticated using (true) with check (true);
drop policy if exists owner_all on public.wholesale_commission_tiers;
create policy owner_all on public.wholesale_commission_tiers for all to authenticated using (true) with check (true);
drop policy if exists owner_all on public.wholesale_orders;
create policy owner_all on public.wholesale_orders for all to authenticated using (true) with check (true);
drop policy if exists owner_all on public.wholesale_order_items;
create policy owner_all on public.wholesale_order_items for all to authenticated using (true) with check (true);
drop policy if exists owner_all on public.import_reservations;
create policy owner_all on public.import_reservations for all to authenticated using (true) with check (true);

grant select, insert, update, delete on table
  public.wholesale_offers,
  public.wholesale_price_tiers,
  public.wholesale_commission_tiers,
  public.wholesale_orders,
  public.wholesale_order_items,
  public.import_reservations
to authenticated;
```

Notas de integridad:
- `commissions` existentes cumplen `source='order'` (default) y `currency='USD'` (default); el check `commissions_source_ref_check` pasa con las filas previas.
- La coherencia de escalones (contiguos, sin huecos, último abierto, primer escalón de comisión = compra mínima) se valida en `validateOfferInput` y en los servicios; Postgres solo valida rangos básicos.
- `orders`/`order_items`: `0004` no las modifica; sus comisiones siguen insertándose sin `source`/`currency` explícitos y toman los defaults (`order`, `USD`). La columna `orders.customer_phone` la añade `0005_scammers.sql` (ver `estafadores.md`), porque el teléfono de nombre libre se persiste y se comprueba contra Estafadores.
- La reserva cancelada conserva su fila de comisión; la exclusión de listados/sumas se hace por estado de la reserva.

Down destructivo (NO ejecutar sin autorización explícita; pierde datos de las tablas nuevas):
```sql
drop table if exists public.import_reservations cascade;
drop table if exists public.wholesale_order_items cascade;
drop table if exists public.wholesale_orders cascade;
drop table if exists public.wholesale_commission_tiers cascade;
drop table if exists public.wholesale_price_tiers cascade;
drop table if exists public.wholesale_offers cascade;
-- commissions: quitar columnas/constraints nuevos y restaurar order_id NOT NULL solo si no hay filas wholesale/import
alter table public.commissions drop constraint if exists commissions_source_ref_check;
alter table public.commissions drop constraint if exists commissions_source_check;
alter table public.commissions drop constraint if exists commissions_currency_check;
alter table public.commissions drop column if exists wholesale_order_id, drop column if exists wholesale_order_item_id,
  drop column if exists import_reservation_id, drop column if exists source, drop column if exists currency;
alter table public.commissions alter column order_id set not null;
alter table public.expenses drop constraint if exists expenses_currency_check;
alter table public.expenses drop column if exists currency;
alter table public.customers drop column if exists is_mipyme, drop column if exists has_import_permit,
  drop column if exists import_permit_number;
```

## Tasks

- [x] T1 -> S7/S5/S6: Dominio base multimoneda y modelos existentes (Customer MIPYME, Expense currency, Commission multi-origen)
- [x] T2 -> S1/S2: Dominio puro de ofertas (validación, escalones, precios y comisiones)
- [x] T3 -> S2/S3/S4: Dominio puro de ventas mayoristas y reservas de importación (cálculo, estados, elegibilidad)
- [x] T4 -> S1/S2: Migración `0004_wholesale.sql` + `WholesaleOfferService` (CRUD, escalones, imágenes)
- [x] T5 -> S3: `WholesaleOrderService` (creación con recálculo en servidor, estados)
- [x] T6 -> S4: `ImportReservationService` (elegibilidad, reserva, estados, pagos 10/90)
- [x] T7 -> S7: UI Clientes (MIPYME/permiso/nº) y Gastos (moneda)
- [x] T8 -> S5: Comisiones multi-origen y multimoneda (servicio + pantalla)
- [x] T9 -> S6: Finanzas multimoneda (lógica pura + servicio + pantalla)
- [x] T10 -> S1/S8: Rutas/shell + pestañas Mayoristas + catálogo de ofertas (lista y diálogo)
- [x] T11 -> S3: Pestaña Ventas mayoristas (lista, nueva venta y detalle con estados)
- [x] T12 -> S4: Pestaña Importaciones (lista, nueva reserva y detalle con estados y 10/90)
- [x] T13 -> S5/S6/S8: Verificación integral, README y gates de migración/deploy (la alerta de Estafadores en los formularios nuevos se integra en `odd/tasks/estafadores.md` tarea E5)

## Execution Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` (o `subagent-driven-development` si el usuario lo elige) para implementar tarea por tarea con TDD. Marcar cada paso con `- [ ]`.

**Goal:** Añadir la sección «Productos mayoristas» (catálogo de ofertas normales e importación, ventas mayoristas, reservas de importación) y unificar Comisiones y Finanzas con origen y moneda, sin alterar Pedidos actuales.

**Architecture:** Angular 22 standalone + signals + Reactive Forms (patrón existente de `features/`), Supabase JS como única capa de datos y lógica de negocio pura en `core/` (dinero, escalones, comisiones, transiciones). Las ofertas se guardan con escalones en dos tablas hijas; las ventas/reservas guardan snapshots y generan filas en la tabla unificada `commissions` con `source` y `currency`. El catálogo reutiliza el bucket privado `product-images` con prefijo `wholesale/`.

**Tech Stack:** Angular 22.3, Vitest 5 + jsdom, `@supabase/supabase-js` 2.121, SweetAlert2 (helpers `swal.ts`), `@primeicons/angular` (`warehouse`, `plus`, `pencil`, `trash`, `eye`, `check-circle`, `undo`, `ban`, `check`, `times`, `plus`), Cloudflare Pages (`gestorventas`).

**Spec:** `odd/tasks/productos-mayoristas.md` (Specs S1–S8 de este documento).

### Global Constraints

- Responder y nombrar UI/mensajes en español; código e identificadores en inglés (patrón del repo).
- Dinero con `roundMoney` (2 decimales); `numeric(14,2)` en tablas nuevas y `commissions.amount`; nunca convertir USD↔CUP.
- Moneda `Currency = 'USD' | 'CUP'`; `formatMoney(1234.5,'USD') === 'USD 1,234.50'`; negativos `-USD 1,234.50`.
- RLS `owner_all` para `authenticated` y grants explícitos DML a `authenticated` en tablas nuevas; `anon` sin acceso; nunca `service_role` en frontend.
- Migraciones re-ejecutables estilo `0003_auto_sku.sql`; **no aplicar** a Supabase producción sin autorización explícita (Gate G1).
- Soft delete (`deleted_at`) en `wholesale_offers`; ventas y reservas nunca se borran, se cancelan/devuelven.
- `commissions`: exactamente una referencia de negocio según `source`; pedidos/ventas `cancelled`/`returned` y reservas `cancelled` se excluyen de listados/sumas; liquidación manual (`pending`/`settled`).
- Imágenes: máx. 6, solo `image/*`, bucket privado `product-images`, paths `wholesale/{offerId}/{uuid}.{ext}`, signed URLs TTL 3600 s.
- No hacer commit/push ni desplegar sin pedido explícito (Gate G2). No tocar `gestor-ventas.pages.dev`.
- Tests y build antes de cerrar: `cd web && npx ng test --watch=false` y `npx ng build`.

### Review Focus

1. **Bordes de escalones de precio y moneda ausente:** 49/50/100/101 cajas aplican el escalón correcto (100 sigue en 0.80; 101 pasa a 0.75) y una moneda sin precio en el escalón lanza error claro en vez de dar 0.
2. **Bloques incompletos y moneda propia de comisión fija:** `fixed_min_purchase` redondea hacia abajo (199→3 bloques de 50=15,000; 250→1 bloque de 200=20,000; 450→2 bloques=40,000) y una comisión fija en CUP dentro de una venta en USD sigue en CUP.
3. **Redondeo 10%/90% en importación:** totales con centavos (33.33 × 3 = 99.99) → reserva 10.00 + saldo 89.99 = 99.99 exacto; comisión fija × contenedores.
4. **Exclusiones, liquidación y totales por moneda:** reserva cancelada en `reserved` no suma en Comisiones ni Finanzas; cancelar con comisión `settled` se rechaza; comisiones de ventas/pedidos cancelados o devueltos se excluyen; USD y CUP nunca se suman entre sí (gastos legados en USD por defecto).
5. **Elegibilidad de importación, transiciones y snapshots:** cliente no MIPYME o sin permiso no se ofrece en el selector y el servicio lo rechaza aunque se invoque directo; `in_transit → cancelled` se rechaza; una oferta pausada/eliminada o editada después no altera los snapshots de ventas ya creadas.

---

### Task 1: Dominio base multimoneda y modelos existentes

**Files:**
- Create: `web/src/app/core/money.ts`, `web/src/app/core/money.spec.ts`
- Modify: `web/src/app/core/models/customer.model.ts` (+ `customer.model.spec.ts`)
- Modify: `web/src/app/core/models/expense.model.ts`
- Modify: `web/src/app/core/models/order.model.ts` (+ `order.model.spec.ts`)
- Modify: `web/src/app/core/models/commission.model.ts` (+ `commission.model.spec.ts`)
- Modify: `web/src/app/features/orders/order.service.ts` (+ `order.service.spec.ts`)
- Modify: `web/src/app/features/orders/order-detail.component.html`

**Interfaces:**
- Produces:
  - `web/src/app/core/money.ts`: `type Currency = 'USD' | 'CUP'`; `CURRENCIES: readonly Currency[] = ['USD','CUP']`; `formatMoney(amount: number, currency: Currency): string`.
  - `Order`: `customerPhone?: string`; `OrderInput`: `customerPhone?: string`; `OrderRow`: `customer_phone?: string | null`; `mapOrder` → `customerPhone: EMPTY_TO_UNDEFINED(row.customer_phone ?? null)`; `OrderWriteRow` hereda `customer_phone` del `OrderRow`. `OrderService.create` envía `customer_phone: input.customerPhone?.trim() || null`. `order-detail.component.html` muestra «Teléfono» si `o.customerPhone` existe.
  - `Customer`: `isMipyme: boolean; hasImportPermit: boolean; importPermitNumber?: string`; `CustomerInput` con los mismos campos editables; `CustomerRow` con `is_mipyme: boolean | null; has_import_permit: boolean | null; import_permit_number: string | null`; `mapCustomer` usa `Boolean(row.is_mipyme)` / `Boolean(row.has_import_permit)`; `toCustomerRow` incluye los tres campos.
  - `Expense`: `currency: Currency`; `ExpenseInput`: `currency: Currency`; `ExpenseRow`: `currency?: string | null`; `mapExpense` → `currency: row.currency === 'CUP' ? 'CUP' : 'USD'`; `toExpenseRow` incluye `currency: input.currency`.
  - `Commission`: `orderId?: string; wholesaleOrderId?: string; wholesaleOrderItemId?: string; importReservationId?: string; source: CommissionSource; currency: Currency`; `CommissionRow.order_id: string | null` + campos nuevos opcionales (`wholesale_order_id?`, `wholesale_order_item_id?`, `import_reservation_id?`, `source?`, `currency?`); `mapCommission` defaults `source: row.source ?? 'order'`, `currency: row.currency === 'CUP' ? 'CUP' : 'USD'`.
  - `CommissionEntry`: `productName?`, `customerName?` (reemplaza `orderCustomerName`), `businessStatus?: OrderStatus | ImportReservationStatus` (reemplaza `orderStatus`), `businessCreatedAt?: string` (reemplaza `orderCreatedAt`); `referenceId: string`; helpers `commissionRoute(entry): string`, `isCommissionExcluded(entry): boolean`, `summarizeCommissions(entries): Record<Currency, { pending: number; settled: number }>`.

- [x] **Step 1: Test fallido de `money.ts`** — casos: `formatMoney(1234.5,'USD') === 'USD 1,234.50'`, `formatMoney(0,'CUP') === 'CUP 0.00'`, `formatMoney(-50,'USD') === '-USD 50.00'`.
- [x] **Step 2: Implementar `money.ts`** y ejecutar el spec (PASS).
- [x] **Step 3: Actualizar tests de modelos** (`customer.model.spec.ts`, `order.model.spec.ts`, `commission.model.spec.ts`) y de `order.service.spec.ts` (`create` envía `customer_phone` recortado o `null`; `mapOrder` mapea `customer_phone`): mapeo de nuevos campos con defaults (`false`, `USD`, `order`), `commissionRoute` (`/orders/x`, `/wholesale/sales/y`, `/wholesale/imports/z`), `isCommissionExcluded` (order/wholesale cancelled|returned; import cancelled; false en estados activos), `summarizeCommissions` separado por moneda. Ejecutar y ver fallos.
- [x] **Step 4: Implementar cambios en modelos** y ejecutar `npx ng test --watch=false --include="src/app/core/**.spec.ts"` y `order.service.spec.ts` (nota: el patrón de include debe terminar en `**.spec.ts`; `src/app/core/**` arrastra .html/.scss y rompe el builder).
- [x] **Step 5: Commit** `feat: dominio base multimoneda y modelos para mayoristas`. — **Omitido por ruling del ledger (sin commits hasta Gate G2; todo queda en el working tree).**

### Task 2: Dominio puro de ofertas mayoristas

**Files:**
- Create: `web/src/app/core/models/wholesale.model.ts` (parte ofertas), `web/src/app/core/wholesale.ts`, `web/src/app/core/wholesale.spec.ts`

**Interfaces:**
- Consumes: `Currency`, `roundMoney`, `OrderStatus`, `CommissionStatus`.
- Produces:
  - Tipos y etiquetas: `WholesaleOfferKind`, `WholesaleOfferStatus`, `WholesaleCommissionType`, `CommissionUnitBasis`, `PriceTier`, `CommissionTier`, `WholesaleOffer`, `WholesaleOfferInput`, `WholesaleOfferFormResult`, `WholesaleOfferRow`, `WholesalePriceTierRow`, `WholesaleCommissionTierRow`; `WHOLESALE_OFFER_KIND_LABELS`, `WHOLESALE_OFFER_STATUS_LABELS`, `WHOLESALE_COMMISSION_TYPE_LABELS`, `COMMISSION_UNIT_BASIS_LABELS`, `MAX_OFFER_IMAGES = 6`; mapeos `mapWholesaleOffer`, `mapPriceTier`, `mapCommissionTier`, `toWholesaleOfferRow`, `toPriceTierRows`, `toCommissionTierRows`.
  - `validateOfferInput(input: WholesaleOfferInput): string[]` (lista vacía = válido).
  - `findPriceTier(tiers: PriceTier[], quantityPackages: number): PriceTier | undefined`; `findCommissionTier(tiers: CommissionTier[], quantityPackages: number): CommissionTier | undefined`.
  - `computeWholesaleLine(offer: WholesaleOffer, quantityPackages: number, currency: Currency): { unitBasePrice: number; unitsTotal: number; subtotal: number; commissionAmount: number; commissionCurrency: Currency }` (lanza `Error` con mensaje en español si no aplica).
  - `formatIsoDate(value?: string | null): string` → `'26/12/2026'` o `'—'`.

**Reglas fijadas para `validateOfferInput`:**
- `supplierId` y `name` obligatorios; `kind` ∈ normal|import; `status` ∈ active|paused.
- Normal: `packageUnit`, `baseUnit` no vacíos; `unitsPerPackage` entero ≥ 1; ≥ 1 escalón de precio; en orden: primer `minQuantity` entero ≥ 1; cada `maxQuantity` entero ≥ `minQuantity`; todos los escalones salvo el último tienen `maxQuantity` y el siguiente `minQuantity === anterior.maxQuantity + 1`; el último no tiene `maxQuantity`; cada escalón tiene `priceUsd` y/o `priceCup` ≥ 0.
- Comisión normal: `percent` → `commissionPercent` 0–100; `per_unit` → `commissionUnitBasis` article|package, `commissionFixedAmount` ≥ 0, `commissionCurrency`; `fixed_min_purchase` → `commissionCurrency`, ≥ 1 escalón de comisión contiguo (mismas reglas, último abierto), primer `minQuantity === priceTiers[0].minQuantity`, `blockSize` entero ≥ 1, `amount` ≥ 0. `fixed_per_container` prohibido en normal.
- Import: `containerPriceUsd` y/o `containerPriceCup` ≥ 0; `commissionType === 'fixed_per_container'`; `commissionFixedAmount` ≥ 0; `commissionCurrency` obligatoria; sin campos de empaque/escalones.

- [x] **Step 1: Escribir tests fallidos** de `validateOfferInput` (oferta normal válida; importación válida; hueco 50–100 + 102; último escalón con `maxQuantity`; escalón sin ningún precio; percent > 100; `fixed_min_purchase` sin escalones; primer escalón de comisión ≠ 50; import con percent; normal con `fixed_per_container`) y de `computeWholesaleLine` con los valores exactos de S2 (50/100/101 cajas, CUP, percent en moneda de venta, `per_unit` artículo 360,000 CUP y empaque 15,000 CUP, bloque de compra mínima 50/100/150/199/200/250/400/450, moneda sin precio → throw).
- [x] **Step 2: Ejecutar** `npx ng test --watch=false --include="src/app/core/wholesale.spec.ts"` → FAIL.
- [x] **Step 3: Implementar** `wholesale.model.ts` (parte ofertas) y `wholesale.ts`.
- [x] **Step 4: Ejecutar** hasta PASS (34/34; fixture per_unit corregido a tier min 30).
- [x] **Step 5: Commit** `feat: cálculo puro de ofertas mayoristas`. — **Omitido por ruling (sin commits hasta Gate G2).**

### Task 3: Dominio puro de ventas mayoristas y reservas

**Files:**
- Modify: `web/src/app/core/models/wholesale.model.ts` (ventas/reservas), `web/src/app/core/wholesale.ts`, `web/src/app/core/wholesale.spec.ts`

**Interfaces:**
- Produces:
  - Ventas: `WholesaleOrder`, `WholesaleOrderWithItems`, `WholesaleOrderItem`, `WholesaleOrderItemInput { offerId: string; quantityPackages: number }`, `WholesaleOrderInput { customerId?: string; customerName: string; customerPhone?: string; channelId?: string; currency: Currency; notes?: string; items: WholesaleOrderItemInput[] }`, `WholesaleOrderRow`, `WholesaleOrderItemRow`, `mapWholesaleOrder`, `mapWholesaleOrderItem`.
  - Importación: `ImportReservationStatus`, `IMPORT_RESERVATION_STATUS_LABELS` (`Reservado`, `En tránsito`, `Llegó al puerto`, `Entregado`, `Cancelado`), `IMPORT_RESERVATION_TRANSITIONS`, `IMPORT_RESERVATION_FLOW`, `canTransitionReservation(from, to): boolean`, `ImportReservation`, `ImportReservationInput { customerId; offerId; containers; currency }`, `ImportReservationRow`, `mapImportReservation`.
  - `computeImportReservation(offer, containers, currency): { unitPrice; total; reserveAmount; balanceAmount; commissionAmount; commissionCurrency }`.
  - `isCustomerImportEligible(customer: Pick<Customer,'isMipyme'|'hasImportPermit'>): boolean`.

- [x] **Step 1: Tests fallidos** — `computeImportReservation` (50,000 USD × 2 → 100,000 / 10,000 / 90,000 / comisión 1,000 USD; 33.33 × 3 → 99.99 / 10.00 / 89.99; moneda sin precio → throw; contenedores 0 → throw; oferta normal → throw); `canTransitionReservation` (reserved→in_transit|cancelled OK; in_transit→cancelled FAIL; in_transit→arrived OK; arrived→delivered OK; delivered/cancelled terminales); `isCustomerImportEligible` (true solo con ambos); mapeos de filas.
- [x] **Step 2: Implementar** y ejecutar `wholesale.spec.ts` (PASS 46/46; suite completa 188/188).
- [x] **Step 3: Commit** `feat: dominio puro de ventas mayoristas y reservas de importación`. — **Omitido por ruling (sin commits hasta Gate G2).**

### Task 4: Migración 0004 + `WholesaleOfferService`

**Files:**
- Create: `supabase/migrations/0004_wholesale.sql` (DDL exacto de la sección «Modelo de datos»)
- Create: `web/src/app/features/wholesale/wholesale-offer.service.ts`, `wholesale-offer.service.spec.ts`

**Interfaces:**
- Produces `WholesaleOfferService`:
  - `list(): Promise<WholesaleOffer[]>` — `deleted_at is null`, embed `supplier:suppliers(name)`, carga escalones y los agrupa por oferta; orden `name` asc.
  - `get(id): Promise<WholesaleOffer | null>`.
  - `create(input: WholesaleOfferInput): Promise<WholesaleOffer>` — valida con `validateOfferInput` (lanza `Error(errores.join('. '))`), inserta oferta + escalones; si fallan los escalones intenta borrar la oferta recién creada (best-effort) y relanza.
  - `update(id, input): Promise<WholesaleOffer>` — rechaza cambiar `kind` (`'No se puede cambiar el tipo de una oferta'`); actualiza oferta y reemplaza escalones (delete + insert por tabla).
  - `setStatus(id, status: WholesaleOfferStatus): Promise<void>`; `remove(id): Promise<void>` (soft delete).
  - `uploadImages(offerId, files: File[]): Promise<string[]>` — valida imágenes y máximo 6 (`MAX_OFFER_IMAGES`), sube a `product-images` en `wholesale/{offerId}/{uuid}.{ext}`, actualiza `wholesale_offers.images`, limpia subidas si falla.
  - `removeImages(offerId, paths: string[]): Promise<void>`; `imageEntries(offer: Pick<WholesaleOffer,'images'>): Promise<{ path: string; url: string | null }[]>`; `imageUrlsForPaths(paths: string[]): Promise<string[]>` (signed URLs 3600 s).

- [x] **Step 1: Tests fallidos del servicio** con Supabase mockeado (mismo estilo que `order.service.spec.ts`): `create` normal inserta oferta + `wholesale_price_tiers`; `create` `fixed_min_purchase` inserta también `wholesale_commission_tiers`; input inválido no llama a Supabase y lanza el mensaje; `update` con distinto `kind` lanza; `list` agrupa escalones y toma `supplierName`; `uploadImages` con archivo no imagen lanza antes de subir y >6 lanza; `removeImages` actualiza `images` y llama `storage.remove`.
- [x] **Step 2: Ejecutar** → FAIL.
- [x] **Step 3: Crear `0004_wholesale.sql`** (revisar sintaxis contra `0001`/`0002`/`0003`; NO aplicar a Supabase) e implementar el servicio.
- [x] **Step 4: Ejecutar** hasta PASS.
- [x] **Step 5: Commit** `feat: migración y servicio de ofertas mayoristas`. *(omitado por ruling: sin commits hasta Gate G2)*

### Task 5: `WholesaleOrderService`

**Files:**
- Create: `web/src/app/features/wholesale/wholesale-order.service.ts`, `wholesale-order.service.spec.ts`

**Interfaces:**
- Consumes: `WholesaleOfferService.get`, `computeWholesaleLine`, `canTransition`.
- Produces `WholesaleOrderService`:
  - `list(status?: OrderStatus): Promise<WholesaleOrder[]>` (created_at desc).
  - `get(id): Promise<WholesaleOrderWithItems | null>`.
  - `create(input: WholesaleOrderInput): Promise<WholesaleOrder>` — exige ≥ 1 ítem; por cada ítem obtiene la oferta (`get`), exige `kind==='normal'`, `status==='active'` y `!deletedAt`; calcula con `computeWholesaleLine(offer, quantityPackages, input.currency)`; inserta `wholesale_orders` (`status:'pending'`, `customer_phone: input.customerPhone?.trim() || null`, `subtotal = total = suma de subtotales`), luego `wholesale_order_items` (snapshots: `offer_id`, `offer_name`, `supplier_id`, `supplier_name`, `package_unit`, `units_per_package`, `base_unit`, `quantity_packages`, `unit_base_price`, `subtotal`, `commission_amount`, `commission_currency`), luego una fila `commissions` por ítem `{ source:'wholesale', wholesale_order_id, wholesale_order_item_id, currency: commission_currency, amount: commission_amount, status:'pending' }`. Fallos parciales se loguean y relanzan (misma limitación que `OrderService`).
  - `updateStatus(id, status: OrderStatus): Promise<WholesaleOrder>` — valida con `canTransition`.

- [x] **Step 1: Tests fallidos** — creación con 2 ofertas de proveedores distintos y comisiones en monedas distintas (verifica payloads insertados en `wholesale_orders` —incluido `customer_phone`—, `wholesale_order_items`, `commissions` y totales); oferta pausada/importación lanza y no inserta; cantidad bajo mínimo lanza; ítems vacíos lanza; `updateStatus` inválido (`delivered → pending`) lanza; `updateStatus` válido actualiza.
- [x] **Step 2: Implementar** y ejecutar (PASS).
- [x] **Step 3: Commit** `feat: servicio de ventas mayoristas`. *(omitado por ruling: sin commits hasta Gate G2)*

### Task 6: `ImportReservationService`

**Files:**
- Create: `web/src/app/features/wholesale/import-reservation.service.ts`, `import-reservation.service.spec.ts`

**Interfaces:**
- Consumes: `CustomerService.get`, `WholesaleOfferService.get`, `computeImportReservation`, `canTransitionReservation`, `isCustomerImportEligible`.
- Produces `ImportReservationService`:
  - `list(): Promise<ImportReservation[]>` (created_at desc); `get(id): Promise<ImportReservation | null>`.
  - `create(input: ImportReservationInput): Promise<ImportReservation>` — revalida cliente elegible (`'El cliente debe ser MIPYME y tener permiso de importación'`) y oferta import activa (`'Oferta de importación no disponible'`); inserta reserva (`status:'reserved'`, snapshots y montos calculados, `reserve_paid_at: null`, `balance_paid_at: null`) y comisión `{ source:'import', import_reservation_id, currency, amount, status:'pending' }`.
  - `updateStatus(id, status: ImportReservationStatus): Promise<ImportReservation>` — valida `canTransitionReservation`; si `status === 'cancelled'` consulta comisiones de la reserva y si alguna es `settled` lanza `'No se puede cancelar: la comisión ya está cobrada. Desmárcala primero.'`.
  - `setReservePaidDate(id, date: string | null): Promise<ImportReservation>`; `setBalancePaidDate(id, date: string | null): Promise<ImportReservation>` — fecha `'YYYY-MM-DD'` válida o `null` (pendiente); actualiza `reserve_paid_at` / `balance_paid_at` + `updated_at`.

- [x] **Step 1: Tests fallidos** con Supabase mockeado — cliente no MIPYME / sin permiso → lanza; oferta pausada o normal → lanza; creación 2 contenedores inserta reserva (100,000 / 10,000 / 90,000) y comisión (1,000 USD); `reserved → in_transit` OK; `in_transit → cancelled` lanza; `cancelled` con comisión `settled` lanza; `setReservePaidDate(id, '2026-12-26')` actualiza y `null` limpia; fecha inválida lanza.
- [x] **Step 2: Implementar** y ejecutar (PASS).
- [x] **Step 3: Commit** `feat: servicio de reservas de importación`. *(omitado por ruling: sin commits hasta Gate G2)*

### Task 7: UI Clientes (MIPYME/permiso) y Gastos (moneda)

**Files:**
- Modify: `web/src/app/features/customers/customer-form-dialog.component.ts` (+ `.spec.ts`)
- Modify: `web/src/app/features/expenses/expense-form-dialog.component.ts` (+ `.spec.ts`)

**Interfaces:**
- Formulario de cliente: controles `isMipyme` y `hasImportPermit` (checkboxes) e `importPermitNumber` (input visible/habilitado solo si `hasImportPermit`; al guardar, si no hay permiso se envía `undefined`). `CustomerInput` resultante incluye los tres campos.
- Formulario de gasto: control `currency` (`select` USD/CUP, default `'USD'` o valor existente); `ExpenseInput` incluye `currency`.

- [x] **Step 1: Tests fallidos** — cliente nuevo con checkboxes marcados y nº de permiso devuelve el input completo; cliente sin permiso no envía nº; edición carga valores guardados. Gasto nuevo por defecto USD; edición conserva CUP.
- [x] **Step 2: Implementar plantillas/controles** y ejecutar los dos specs (PASS).
- [x] **Step 3: Commit** `feat: clientes MIPYME con permiso de importación y moneda en gastos`. *(omitado por ruling: sin commits hasta Gate G2)*

### Task 8: Comisiones multi-origen y multimoneda

**Files:**
- Modify: `web/src/app/features/commissions/commission.service.ts` (+ `.spec.ts`)
- Modify: `web/src/app/features/commissions/commissions.component.ts`, `commissions.component.html`, `commissions.component.scss` (+ `.spec.ts`)

**Interfaces:**
- `CommissionService.list(filter)` — select `'*, order:orders(*), wholesale_order:wholesale_orders(*), reservation:import_reservations(*), item:order_items(product_name), wholesale_item:wholesale_order_items(offer_name)'`; aplica `status`/`from`/`to` sobre `commissions.created_at` como antes; mapea con `mapCommissionEntry` y filtra `!isCommissionExcluded(entry)`.
- Pantalla: columnas `select, origin, reference, customer, item, amount, status, date, actions`; `reference` es `RouterLink` a `commissionRoute(entry)`; totales con `summarizeCommissions(entries())` mostrados por moneda (Pendientes/Cobradas USD y CUP); `money(amount, currency) = formatMoney(amount, currency)`; etiqueta de estado de negocio con `ORDER_STATUS_LABELS` o `IMPORT_RESERVATION_STATUS_LABELS`.

- [x] **Step 1: Actualizar tests fallidos de `commission.service.spec.ts`** — la query usa los nuevos embeds y filtra exclusiones de los 3 orígenes en cliente; conserva filtros status/fecha; settle/unsettle sin cambios.
- [x] **Step 2: Tests fallidos de `commissions.component.spec.ts`** — renderiza filas de los 3 orígenes con moneda y origen; totales separados USD/CUP; referencia enlaza la ruta correcta; liquidar seleccionadas sigue funcionando.
- [x] **Step 3: Implementar servicio, componente y plantilla**; ejecutar specs (PASS).
- [x] **Step 4: Commit** `feat: comisiones multi-origen con moneda y totales separados`. *(omitado por ruling: sin commits hasta Gate G2)*

### Task 9: Finanzas multimoneda

**Files:**
- Modify: `web/src/app/core/finance.ts` (+ `finance.spec.ts`)
- Modify: `web/src/app/features/finance/finance.service.ts` (create `finance.service.spec.ts`)
- Modify: `web/src/app/features/finance/finance.component.ts`, `finance.component.html`, `finance.component.scss` (create `finance.component.spec.ts`)

**Interfaces:**
- `core/finance.ts`: `CurrencyTotals { commissionsCollected; commissionsPending; expenses; net }`; `FinanceSummary { USD: CurrencyTotals; CUP: CurrencyTotals }`; `CurrencyAmount { amount: number; currency: Currency }`; `FinanceMovement.currency: Currency`; `buildFinanceSummary(input: { commissionsCollected: CurrencyAmount[]; commissionsPending: CurrencyAmount[]; expenses: CurrencyAmount[] }): FinanceSummary`; `expenseToMovement(e)` incluye `currency: e.currency`.
- `FinanceService`: inyecta `CommissionService` y `ExpenseService`; `summary(from,to)` y `movements(from,to)` obtienen `commissionService.list({status:'settled'})` y `{status:'pending'}` + gastos del rango; filtran en memoria por `Date.parse(settledAt)` / `Date.parse(createdAt)` entre `startOfDay(from)` y `endOfDay(to)`; construyen resumen por moneda y movimientos con `label` (`productName` o `Comisión`), `detail` (cliente · origen `#ref`), `currency`.
- Pantalla: dos bloques de métricas (USD y CUP) con Cobradas, Pendientes, Gastos y Neto (`formatMoney`); tabla de movimientos con columna Moneda y `signedAmount` (`+USD 10.00`, `-CUP 250.00`, pendientes sin signo).

- [x] **Step 1: Reescribir tests fallidos de `core/finance.spec.ts`** — resumen por moneda con comisiones USD/CUP y gasto CUP: neto USD y neto CUP independientes; pending no cuenta en neto; gasto sin moneda (`currency` ausente en mock de fila) mapea USD.
- [x] **Step 2: Crear `finance.service.spec.ts` fallido** — comisión de reserva `cancelled` excluida por `CommissionService.list` (el mock devuelve solo no excluidas) y rango de `settled_at`/`created_at` respetado; movimientos incluyen moneda y origen.
- [x] **Step 3: Implementar `core/finance.ts` y `FinanceService`**; ejecutar specs (PASS).
- [x] **Step 4: Crear `finance.component.spec.ts` fallido** — renderiza totales USD y CUP separados y fila de movimiento con moneda; implementar componente/plantilla; ejecutar (PASS).
- [x] **Step 5: Commit** `feat: finanzas con totales separados por moneda`. *(omitado por ruling: sin commits hasta Gate G2)*

### Task 10: Rutas/shell + pestañas Mayoristas + catálogo de ofertas

**Files:**
- Modify: `web/src/app/app.routes.ts`, `web/src/app/features/shell/shell.component.ts`, `shell.component.html` (+ `shell.component.spec.ts`)
- Create: `web/src/app/features/wholesale/wholesale.component.ts` (+ `.html/.scss/.spec.ts`)
- Create: `web/src/app/features/wholesale/offers/wholesale-offers.component.ts` (+ `.html/.scss/.spec.ts`)
- Create: `web/src/app/features/wholesale/offers/wholesale-offer-form-dialog.component.ts` (+ `.spec.ts`)

**Interfaces:**
- Rutas: `/wholesale` → `WholesaleComponent` (título «Productos mayoristas — Gestor de Ventas»); las rutas de detalle se añaden en T11/T12.
- Shell: `navItems` añade `{ path: '/wholesale', label: 'Mayoristas', icon: 'warehouse' }` tras Pedidos; import `Warehouse` de `@primeicons/angular/warehouse`; `@case ('warehouse')` con `<svg data-p-icon="warehouse" class="nav-icon" ...>`.
- `WholesaleComponent`: señal `tab = signal<'catalog'|'sales'|'imports'>('catalog')`; botones de pestaña «Catálogo», «Ventas mayoristas», «Importaciones»; renderiza los componentes hijos (en T10 solo catálogo; ventas/importaciones se conectan en T11/T12).
- `WholesaleOffersComponent`: carga ofertas + proveedores; filtros por tipo y estado; tabla con proveedor, nombre, tipo, resumen de precio/comisión, estado y acciones (Editar, Pausar/Activar, Eliminar con `confirmAction`); «Nueva oferta» abre el diálogo.
- `WholesaleOfferFormDialogComponent`: `MODAL_DATA = { offer: WholesaleOffer | null; imageEntries: { path: string; url: string | null }[] }`; devuelve `WholesaleOfferFormResult`. Campos según S1; `kind` deshabilitado en edición; `priceTiers` y `commissionTiers` como `FormArray`; imágenes: lista de existentes (quitar marca `removedImagePaths`) y selección de archivos nuevos (`newFiles`, valida `validateImageFiles(newFiles, existingRestantes)`); proveedor actual añadido a opciones si ya no está en la lista; al guardar llama `validateOfferInput` y si hay errores los muestra en `formError` sin cerrar. El padre orquesta: `create/update` → `uploadImages(newFiles)` → `removeImages(removedImagePaths)` → toast + recarga (si falla la subida, toast de error y recarga porque la oferta ya quedó guardada).

- [x] **Step 1: Tests fallidos de shell/rutas** — `navItems` contiene `/wholesale` con icono `warehouse`; el template renderiza `svg[data-p-icon="warehouse"]`; ruta `/wholesale` existe con `title`.
- [x] **Step 2: Tests fallidos de `WholesaleOfferFormDialogComponent`** — crear oferta normal válida devuelve `input` con escalones; escalones con hueco muestra `formError` y no cierra; importación sin precio muestra error; edición mantiene `kind` y carga escalones; superar 6 imágenes muestra error.
- [x] **Step 3: Tests fallidos de `WholesaleOffersComponent`** — lista ofertas y filtra; pausar llama `setStatus`; eliminar confirma y llama `remove`; abrir edición carga `imageEntries`.
- [x] **Step 4: Implementar** y ejecutar specs (PASS).
- [x] **Step 5: Commit** `feat: catálogo de ofertas mayoristas en la sección Mayoristas`. *(omitado por ruling: sin commits hasta Gate G2)*

### Task 11: Pestaña Ventas mayoristas

**Files:**
- Modify: `web/src/app/app.routes.ts`, `web/src/app/features/wholesale/wholesale.component.ts` (+ `.spec.ts`)
- Create: `web/src/app/features/wholesale/sales/wholesale-sales.component.ts` (+ `.html/.scss/.spec.ts`)
- Create: `web/src/app/features/wholesale/sales/wholesale-order-form-dialog.component.ts` (+ `.spec.ts`)
- Create: `web/src/app/features/wholesale/sales/wholesale-order-detail.component.ts` (+ `.html/.scss/.spec.ts`)

**Interfaces:**
- Ruta `wholesale/sales/:id` → `WholesaleOrderDetailComponent`; pestaña «Ventas mayoristas» monta `WholesaleSalesComponent`.
- `WholesaleSalesComponent`: lista con filtro de estado y botón «Nueva venta»; al crear navega a `/wholesale/sales/:id`; `money(value, currency)` con `formatMoney`.
- `WholesaleOrderFormDialogComponent`: `MODAL_DATA` sin datos; carga ofertas activas normales, clientes y canales; controles `customerId`, `customerName`, `customerPhone` (solo visible para nombre libre; **se persiste** en la venta y se envía recortado o `undefined` en `WholesaleOrderInput`), `channelId`, `currency` (default `'USD'`), `notes`, `items` (`FormArray` con `offerId` y `quantityPackages`); métodos `lineFor(item)` → `{ calc } | { error }` usando `computeWholesaleLine`; muestra error por ítem; totales: subtotal/total en moneda de venta y comisiones agrupadas por moneda; `submit()` valida todas las líneas, si hay error muestra `formError` y no cierra; si no, cierra con `WholesaleOrderInput` (`customerPhone` + `offerId` + `quantityPackages` por ítem).
- `WholesaleOrderDetailComponent`: carga venta + ítems; cabecera (cliente, teléfono si existe, canal, estado, moneda, notas); tabla de ítems (oferta, proveedor, empaque, cantidad empaques, unidades totales = `quantityPackages × unitsPerPackage`, precio unidad base, subtotal, comisión + moneda); comisiones totales por moneda; botones de transición con `ORDER_TRANSITIONS`/`canTransition` y `confirmAction`; llama `updateStatus`; errores con toast.

- [x] **Step 1: Tests fallidos del formulario** — añadir ítem de oferta con 50 cajas calcula subtotal/comisión; 49 cajas muestra error de mínimo y `submit` no cierra; venta con 2 ofertas de distinto proveedor arma `items` y `currency`; cambio de moneda sin precio muestra error.
- [x] **Step 2: Tests fallidos de lista y detalle** — lista muestra total con moneda y navega; detalle muestra ítems con snapshots y solo ofrece transiciones válidas; cancelar pide confirmación y llama `updateStatus`.
- [x] **Step 3: Implementar** (incluye conectar pestaña en `WholesaleComponent`) y ejecutar specs (PASS).
- [x] **Step 4: Commit** `feat: ventas mayoristas normales con lista, alta y detalle`. *(omitido por ruling: sin commits hasta Gate G2)*

### Task 12: Pestaña Importaciones

**Files:**
- Modify: `web/src/app/app.routes.ts`, `web/src/app/features/wholesale/wholesale.component.ts` (+ `.spec.ts`)
- Create: `web/src/app/features/wholesale/imports/import-reservations.component.ts` (+ `.html/.scss/.spec.ts`)
- Create: `web/src/app/features/wholesale/imports/import-reservation-form-dialog.component.ts` (+ `.spec.ts`)
- Create: `web/src/app/features/wholesale/imports/import-reservation-detail.component.ts` (+ `.html/.scss/.spec.ts`)

**Interfaces:**
- Ruta `wholesale/imports/:id` → `ImportReservationDetailComponent`; pestaña «Importaciones» monta `ImportReservationsComponent`.
- `ImportReservationsComponent`: lista con filtro de estado y botón «Nueva reserva»; columnas cliente, oferta, contenedores, moneda, total, estado, 10% (fecha o «Pendiente»), 90% (fecha o «Pendiente»), acciones (Ver).
- `ImportReservationFormDialogComponent`: carga clientes (`CustomerService.list().filter(isCustomerImportEligible)`) y ofertas activas de importación; si no hay clientes elegibles muestra aviso; controles `customerId`, `offerId`, `currency`, `containers`; vista previa con `computeImportReservation` (precio/contenedor, total, reserva 10%, saldo 90%, comisión fija × contenedores con su moneda) o error; `submit()` valida, muestra `formError` si aplica o cierra con `ImportReservationInput`.
- `ImportReservationDetailComponent`: carga reserva; cabecera y flujo de estados (`IMPORT_RESERVATION_FLOW`); botones de transición según `canTransitionReservation` (no muestra Cancelar si no está `reserved`); confirmación con `confirmAction`; llama `updateStatus` y muestra `err.message` en fallo (p. ej. comisión cobrada). Pagos 10%/90%: por cada uno, si `reservePaidAt`/`balancePaidAt` existe muestra fecha (`formatIsoDate`) + «Marcar pendiente» (`setReservePaidDate(id, null)` / `setBalancePaidDate(id, null)`); si no, input date (default hoy, `DateValueAccessorDirective`) + «Marcar pagado» (`toIsoDate(date)`); recarga y toast.

- [x] **Step 1: Tests fallidos del formulario** — solo lista clientes elegibles; sin clientes elegibles muestra aviso; 2 contenedores × 50,000 USD muestra total 100,000 / reserva 10,000 / saldo 90,000 / comisión 1,000 USD; contenedores 0 muestra error y no cierra; envío devuelve `ImportReservationInput`.
- [x] **Step 2: Tests fallidos de lista y detalle** — lista pinta fechas de pago o «Pendiente»; detalle en `reserved` ofrece «En tránsito» y «Cancelar»; en `in_transit` no ofrece «Cancelar»; marcar pagado llama `setReservePaidDate` con la fecha ISO; cancelar con error del servicio muestra el mensaje.
- [x] **Step 3: Implementar** (conectar pestaña en `WholesaleComponent`) y ejecutar specs (PASS).
- [x] **Step 4: Commit** `feat: reservas de importación con estados y pagos 10/90`. *(omitido por ruling: sin commits hasta Gate G2)*

### Task 13: Verificación integral, README y gates

**Files:**
- Modify: `README.md` (contadores de tests y breve descripción de la sección Mayoristas/Comisiones multimoneda)

- [x] **Step 1:** Ejecutar `cd web && npx ng test --watch=false` → todos los specs en verde. **Evidencia (2026-12-27):** 47 archivos / 341 tests PASS (incluye los 2 tests nuevos de los bugfixes T8/T9).
- [x] **Step 2:** Ejecutar `cd web && npx ng build` → build correcto (solo aviso preexistente de presupuesto > 500 kB). **Evidencia:** `main-KQ5QDQ73.js` 994.06 kB (209.30 kB transfer), `styles-ABG6PO2X.css` 18.72 kB (4.44 kB), inicial 1.01 MB (213.74 kB); único aviso de presupuesto excedido por 512.77 kB.
- [x] **Step 3: Revisión de seguridad del diff** — RLS/grants de las 6 tablas nuevas, check constraints, escapes de HTML en plantillas, sin secretos, validación de importes/cantidades en cliente y servicio, fechas validadas, sin `service_role`. **Evidencia:** verificado en Supabase producción (G1): tablas nuevas con RLS activa, policy `owner_all` solo `authenticated`, grants DML solo `authenticated` (`anon` todo `false`), constraints e índices esperados, triggers `updated_at`; sin `innerHTML`/`bypassSecurityTrust`/`eval` en `web/src`; sin secretos ni `service_role`; HTML de alerta escapado con `escapeHtml`; payloads y validaciones revisados contra el esquema.
- [x] **Step 4: Revisión de regresiones** — Pedidos normales siguen creando comisiones USD (`source='order'` por default); `ProductService` intacto; Comisiones/Finanzas muestran datos legados en USD; README actualizado (contar specs/tests reales y tamaño de build real). **Evidencia:** backfill en producción: 0 gastos no-USD, 0 comisiones no-USD/no-`order`, 3 clientes existentes con `is_mipyme=false`/`has_import_permit=false`; 2 bugs reales corregidos con TDD (T8: `CommissionService.list` con `order:orders(*)` LEFT JOIN y exclusión en cliente con `isCommissionExcluded`; T9: `FinanceService` filtra gastos por `expense_date` vía `ExpenseService.list({ from, to })`); README actualizado (47 specs/341 tests, build 994.06 kB main / 18.72 kB CSS).
- [x] **Step 5: Commit** `docs: actualizar README con productos mayoristas` (si el usuario pidió commit). — **Omitido por ruling: sin commits hasta Gate G2.**
- [x] **Step 6: GATE G1 (bloqueante):** pedir autorización explícita al usuario para aplicar `0004_wholesale.sql` a Supabase producción (vía API/CLI de Supabase con las credenciales del `.txt`, sin imprimir secretos) y verificar tablas/constraints/grants. Si ya se ejecutó `odd/tasks/estafadores.md` (orden recomendado: T1–T12 → E1–E6 → esta tarea), pedir en el mismo gate la autorización para `0005_scammers.sql` y verificar también su tabla, índices, RLS y grants. Sin autorización, detenerse aquí. — **Aplicado y verificado en Supabase producción (2026-12-27, autorización explícita del usuario):** `0004_wholesale.sql` (corregido: el `check (total >= 0)` inline de `import_reservations.total` se renombró a `import_reservations_total_nonnegative_check` para evitar el `42710` contra la constraint `import_reservations_total_check`) y `0005_scammers.sql` aplicadas OK; verificadas columnas, constraints, RLS, policies `owner_all` (solo `authenticated`), grants DML (solo `authenticated`; `anon` sin privilegios), índices (incluido GIN `scammers_phones_normalized_gin_idx`), triggers `updated_at`, backfill y `NOTIFY pgrst, 'reload schema'`.
- [ ] **Step 7: GATE G2 (bloqueante):** solo si el usuario pide explícitamente commit/push y despliegue: `git push`, `cd web && npx ng build && npx wrangler pages deploy dist/web/browser --project-name=gestorventas --branch=main`, verificar la URL publicada. La integración de la alerta de Estafadores en los formularios de venta se completa en `odd/tasks/estafadores.md` (E5) antes de desplegar. **(Pendiente: sin autorización explícita; no se ejecutó commit/push/deploy.)**

## Log

L1. Solicitud (2026-12-26): «quiero crear dos nuevas secciones que necesito en el sistema: 1- Productos mayoristas, 2- Estafadores».
L2. Contexto del usuario: proveedores nuevos con productos mayoristas y precios por venta mínima (imágenes de referencia); comisiones fijas, porcentaje, por unidades y por contenedor; proveedor de importaciones solo para clientes MIPYME con permiso de importación; reserva 10% y 90% al llegar al puerto; comisión fija por contenedor.
L3. Decisiones del brainstorming: Opción A (sección propia con catálogo y ventas/reservas propias; Pedidos actuales solo productos normales); precio por unidad base con escalones y mínimo = inicio del primer escalón; moneda de pago elegida en la venta sin conversión; comisiones fijas con moneda propia; totales separados USD/CUP en Comisiones y Finanzas; venta normal puede mezclar proveedores; estados de ventas mayoristas iguales a pedidos; reserva de uno o varios contenedores para un cliente MIPYME con permiso; precio único por contenedor sin cupo; estados de reserva `reservado → en tránsito → llegó al puerto → entregado`; cancelable solo en `reservado`; 10%/90% pagados/pendientes con fecha; comisión fija por contenedor pendiente al reservar y liquidación manual; en Clientes casillas MIPYME y permiso de importación (con nº opcional).
L4. Ejemplos confirmados por el usuario: comisión por unidad = por artículo/unidad base (500 × 24 = 12,000/caja) o por empaque (500 × 30 = 15,000); fija por compra mínima con bloques: 50–199 → 5,000 CUP por bloque de 50 y 200+ → 20,000 CUP por bloque de 200 (50→5,000; 100→10,000; 150→15,000; 200→20,000; 250→20,000; 400→40,000; 450→40,000).
L5. Ruta SDD Critical: este documento requiere aprobación explícita antes de escribir código, y autorización separada antes de aplicar `0004_wholesale.sql` en Supabase y de desplegar.
L6. Aprobación (2026-12-26): plan aprobado; ejecución nativa (sin subagentes); supuestos confirmados con cambio en el supuesto 2: el teléfono escrito para nombre libre en pedidos/ventas **sí se guarda** (`orders.customer_phone` en `0005_scammers.sql`, `wholesale_orders.customer_phone` en `0004_wholesale.sql`). Regla de ejecución: sin commits ni rama nueva; todo queda en el working tree sobre `main` hasta autorización G2.
L7. Bugfixes y G1 (2026-12-27): la revisión de integración detectó 2 regresiones reales, corregidas con TDD antes del cierre: (a) T8 `CommissionService.list` usaba `order:orders!inner(*)` + `.not('order.status', ...)`, que descarta en PostgREST las comisiones mayoristas/importación (`order_id NULL`); se cambió a `order:orders(*)` (LEFT JOIN) y exclusión en cliente con `isCommissionExcluded` (spec 8/8). (b) T9 `FinanceService` filtraba gastos por `createdAt` en lugar de `expense_date`; ahora delega en `ExpenseService.list({ from, to })` con `toExpenseDateRange` (spec 4/4). Al aplicar `0004_wholesale.sql` en producción, PostgreSQL falló con `42710` porque el `check (total >= 0)` inline de `import_reservations.total` recibía el nombre automático `import_reservations_total_check`, chocando con la constraint explícita homónima; se renombró el check inline a `import_reservations_total_nonnegative_check` en la migración (y en el DDL de este plan) y se aplicó. Gate G1 autorizado por el usuario: `0004_wholesale.sql` y `0005_scammers.sql` aplicadas y verificadas en Supabase producción (`lzcmbhuoyahztdzmorja`): columnas, constraints, RLS, policies `owner_all` solo `authenticated`, grants DML solo `authenticated` (`anon` sin privilegios), índices (incluido GIN `scammers_phones_normalized_gin_idx`), triggers `updated_at`, backfill de gastos/comisiones y `NOTIFY pgrst, 'reload schema'`. G2 (commit/push/deploy) queda pendiente de autorización explícita. Suite final 47 archivos / 341 tests PASS; `npx ng build` OK (`main-KQ5QDQ73.js` 994.06 kB / 209.30 kB transfer; CSS 18.72 kB / 4.44 kB; inicial 1.01 MB / 213.74 kB; aviso preexistente >500 kB).
L8. Fix UI Finanzas/Comisiones (2026-12-27): reporte del usuario con captura («la UI de las finanzas está rota»). Causa raíz: T9 sustituyó el markup `.ledger`/`.ledger-cell` por `.metrics`/`.metric-block` sin añadir reglas CSS (y `finance.component.scss` quedó con los `.ledger*` huérfanos), y T8 dejó `.totals`/`.total-block` en Comisiones sin estilos; ambos resúmenes salían como texto plano. Corregido con TDD: tests fallidos primero en `finance.component.spec.ts` (3/3) y `commissions.component.spec.ts` (5/5) verificando tarjetas por moneda, etiquetas/valores, Neto positivo/negativo y `display: grid` computado. Finanzas renderiza dos tarjetas ledger (encabezado USD/CUP; Cobradas, Pendientes, Gastos y Neto con Neto destacado en `--color-board`) y Comisiones dos tarjetas de totales (Pendiente/Cobrada por moneda), con media queries responsive; verificación visual con vista previa estática en Chrome headless (1440 px y 500 px). Suite completa 47 archivos / 343 tests PASS; `npx ng build` OK (`main-L7VB5KCU.js` 997.21 kB / 209.64 kB transfer; CSS 18.72 kB / 4.44 kB; inicial 1.02 MB / 214.08 kB; aviso preexistente >500 kB). G2 sigue pendiente.
