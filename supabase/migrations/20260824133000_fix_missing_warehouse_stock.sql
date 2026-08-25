-- =============================================================================
-- PROD tenía warehouses (ERP) pero no warehouse_stock ni
-- physical_warehouse_quantity. get_inventory_overview las llama y fallaba.
-- Idempotente: se puede aplicar aunque 20260822240000 ya exista en otro entorno.
-- =============================================================================

create table if not exists public.warehouse_stock (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  quantity integer not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now()
);

create unique index if not exists warehouse_stock_variant_uidx
  on public.warehouse_stock (warehouse_id, product_id, variant_id)
  where variant_id is not null;

create unique index if not exists warehouse_stock_base_uidx
  on public.warehouse_stock (warehouse_id, product_id)
  where variant_id is null;

create index if not exists warehouse_stock_product_idx
  on public.warehouse_stock (product_id, variant_id);

alter table public.warehouse_stock enable row level security;

drop policy if exists "warehouse_stock_admin_all" on public.warehouse_stock;
drop policy if exists "warehouse_stock_staff_select" on public.warehouse_stock;

create policy "warehouse_stock_admin_all"
  on public.warehouse_stock for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "warehouse_stock_staff_select"
  on public.warehouse_stock for select to authenticated
  using (public.is_staff());

create or replace function public.physical_warehouse_quantity(p_product_id uuid, p_variant_id uuid)
returns integer
language sql
stable
set search_path = public
as $$
  select coalesce(sum(ws.quantity), 0)::integer
  from public.warehouse_stock ws
  join public.warehouses w on w.id = ws.warehouse_id
  where w.is_active
    and not w.maps_to_store
    and ws.product_id = p_product_id
    and ws.variant_id is not distinct from p_variant_id;
$$;

grant execute on function public.physical_warehouse_quantity(uuid, uuid) to authenticated;
