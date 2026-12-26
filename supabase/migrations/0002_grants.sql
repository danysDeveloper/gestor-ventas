-- gestor-ventas — grants explícitos para la Data API (PostgREST)
--
-- Desde 2026 Supabase ya no concede permisos DML automáticamente a las tablas
-- nuevas de `public` (ver https://github.com/orgs/supabase/discussions/45329).
-- Sin estos GRANT, PostgREST devuelve 42501 «permission denied for table ...»
-- aunque RLS y las políticas estén bien.
--
-- Solo se concede a `authenticated`: la app exige login y las políticas RLS
-- son para usuarios autenticados. `anon` queda sin acceso a las tablas.

grant select, insert, update, delete on table
  public.suppliers,
  public.products,
  public.channels,
  public.product_channels,
  public.customers,
  public.orders,
  public.order_items,
  public.commissions,
  public.expenses
to authenticated;
