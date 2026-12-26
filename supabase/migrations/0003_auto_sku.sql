-- gestor-ventas — SKU automático secuencial (PRO-0001, PRO-0002, ...)
--
-- El SKU se genera en Postgres al insertar para que sea atómico y único aunque
-- el cliente no lo envíe. La secuencia empieza en 2 para que el primer SKU
-- generado sea PRO-0002: el producto existente con SKU '0001' no se renombra.
--
-- `create sequence if not exists` y `drop trigger if exists` hacen la migración
-- re-ejecutable sin consumir números ni duplicar el trigger.

create sequence if not exists public.products_sku_seq as bigint start with 2;

create or replace function public.generate_product_sku()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sku is null or pg_catalog.btrim(new.sku) = '' then
    new.sku := 'PRO-' || pg_catalog.lpad(pg_catalog.nextval('public.products_sku_seq')::text, 4, '0');
  end if;
  return new;
end;
$$;

-- La función solo se invoca como trigger (PostgREST no expone funciones que
-- devuelven trigger): sin EXECUTE para los roles de la Data API. El disparo del
-- trigger no comprueba EXECUTE; solo se exige al crearlo (lo hace el owner).
revoke all on function public.generate_product_sku() from public, anon, authenticated;

drop trigger if exists products_auto_sku on public.products;
create trigger products_auto_sku
  before insert on public.products
  for each row execute function public.generate_product_sku();

-- Permisos de secuencia explícitos para la Data API (Supabase 2026):
-- se parte de cero y solo `authenticated` recibe usage/select.
revoke all on sequence public.products_sku_seq from public, anon, authenticated;
grant usage, select on sequence public.products_sku_seq to authenticated;
