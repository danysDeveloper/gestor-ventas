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
      and commission_percent is null
      and commission_unit_basis is null
      and commission_fixed_amount is null
      and commission_currency is not null)
    or (commission_type = 'fixed_per_container'
      and commission_percent is null
      and commission_unit_basis is null
      and commission_fixed_amount is not null
      and commission_currency is not null)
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
