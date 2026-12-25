-- gestor-ventas — schema inicial (Fase 0)
-- Usuario único: RLS permite todo a usuarios autenticados.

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
