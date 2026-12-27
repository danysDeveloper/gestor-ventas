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
