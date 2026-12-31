-- gestor-ventas — Seguimiento de clientes (postventa y encargos)
-- Aditiva y re-ejecutable. No modifica datos existentes.

create table if not exists public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  customer_name text not null,
  phone text,
  kind text not null,
  subject text,
  note text,
  status text not null default 'pendiente',
  next_contact_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint follow_ups_customer_name_check check (btrim(customer_name) <> ''),
  constraint follow_ups_kind_check check (kind in ('postventa', 'encargo')),
  constraint follow_ups_status_check check (status in ('pendiente', 'contactado', 'resuelto'))
);

drop trigger if exists follow_ups_updated_at on public.follow_ups;
create trigger follow_ups_updated_at before update on public.follow_ups
  for each row execute function set_updated_at();

create index if not exists follow_ups_deleted_idx on public.follow_ups (deleted_at);
create index if not exists follow_ups_next_contact_idx on public.follow_ups (next_contact_date);
create index if not exists follow_ups_created_at_idx on public.follow_ups (created_at desc);

alter table public.follow_ups enable row level security;

drop policy if exists owner_all on public.follow_ups;
create policy owner_all on public.follow_ups for all to authenticated
  using (true) with check (true);

grant select, insert, update, delete on table public.follow_ups to authenticated;
