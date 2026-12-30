-- gestor-ventas — Vales de venta por proveedor (plantillas de WhatsApp)
-- Cada proveedor guarda una lista de vales: [{ "title": "...", "template": "..." }].
-- Aditiva y re-ejecutable. No modifica datos existentes.

alter table public.suppliers
  add column if not exists vales jsonb not null default '[]'::jsonb;

alter table public.suppliers
  drop constraint if exists suppliers_vales_array_check;

alter table public.suppliers
  add constraint suppliers_vales_array_check check (jsonb_typeof(vales) = 'array');

-- RLS y grants de `suppliers` (0001/0002) ya cubren esta columna.
