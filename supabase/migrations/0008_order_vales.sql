-- gestor-ventas — Vales guardados por pedido
-- Cada pedido guarda los vales que se cargaron al crearlo:
-- [{ "supplierId": "...", "supplierName": "...", "title": "...", "text": "..." }].
-- Aditiva y re-ejecutable. No modifica datos existentes.

alter table public.orders
  add column if not exists vales jsonb not null default '[]'::jsonb;

alter table public.orders
  drop constraint if exists orders_vales_array_check;

alter table public.orders
  add constraint orders_vales_array_check check (jsonb_typeof(vales) = 'array');

-- RLS y grants de `orders` (0001/0002) ya cubren esta columna.
