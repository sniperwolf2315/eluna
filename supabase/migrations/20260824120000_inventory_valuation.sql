-- =============================================================================
-- Valor de mercancía al precio de compra, desglosado por bodega.
-- Crea warehouse_stock si aún no existe (PROD puede tener warehouses sin esa tabla).
-- get_inventory_overview incluye cost_price y cantidades por bodega.
-- get_inventory_valuation resume unidades y valor por bodega (y vendedores).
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

create or replace function public.get_inventory_overview()
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  return json_build_object(
    'vendors', coalesce((
      select json_agg(row order by row.vendor_name)
      from (
        select p.id as vendor_id, coalesce(p.full_name, u.email) as vendor_name
        from public.profiles p
        join auth.users u on u.id = p.id
        where p.is_vendor = true
      ) row
    ), '[]'::json),
    'warehouses', coalesce((
      select json_agg(row order by row.maps_to_store desc, row.code)
      from (
        select w.id, w.code, w.name, w.maps_to_store, w.is_active
        from public.warehouses w
        where w.is_active
      ) row
    ), '[]'::json),
    'lines', coalesce((
      select json_agg(row order by row.product_name, row.size_label, row.color_label)
      from (
        select
          t.product_id,
          t.variant_id,
          t.product_name,
          t.size_label,
          t.color_label,
          t.cost_price,
          t.store_quantity,
          t.physical_quantity,
          coalesce(t.vendor_stocks, '[]'::json) as vendor_stocks,
          coalesce(t.warehouse_stocks, '[]'::json) as warehouse_stocks,
          t.store_quantity + t.physical_quantity + coalesce(t.vendor_total, 0) as total_quantity
        from (
          select
            p.id as product_id,
            pv.id as variant_id,
            p.name as product_name,
            coalesce(pv.size_label, '') as size_label,
            coalesce(pv.color_label, '') as color_label,
            p.cost_price,
            pv.stock as store_quantity,
            public.physical_warehouse_quantity(p.id, pv.id) as physical_quantity,
            (
              select coalesce(sum(vs.quantity), 0)
              from public.vendor_stock vs
              where vs.product_id = p.id and vs.variant_id = pv.id
            ) as vendor_total,
            (
              select json_agg(
                json_build_object(
                  'vendor_id', vs.vendor_id,
                  'vendor_name', coalesce(pr.full_name, u.email),
                  'quantity', vs.quantity
                )
                order by coalesce(pr.full_name, u.email)
              )
              from public.vendor_stock vs
              join public.profiles pr on pr.id = vs.vendor_id
              join auth.users u on u.id = vs.vendor_id
              where vs.product_id = p.id
                and vs.variant_id = pv.id
                and vs.quantity > 0
            ) as vendor_stocks,
            (
              select json_agg(
                json_build_object(
                  'warehouse_id', w.id,
                  'code', w.code,
                  'name', w.name,
                  'maps_to_store', w.maps_to_store,
                  'quantity', coalesce(ws.quantity, 0)
                )
                order by w.maps_to_store desc, w.code
              )
              from public.warehouses w
              left join public.warehouse_stock ws
                on ws.warehouse_id = w.id
               and ws.product_id = p.id
               and ws.variant_id = pv.id
              where w.is_active and not w.maps_to_store
            ) as warehouse_stocks
          from public.products p
          join public.product_variants pv on pv.product_id = p.id
          where p.is_active = true

          union all

          select
            p.id,
            null::uuid,
            p.name,
            '',
            '',
            p.cost_price,
            p.stock,
            public.physical_warehouse_quantity(p.id, null::uuid),
            (
              select coalesce(sum(vs.quantity), 0)
              from public.vendor_stock vs
              where vs.product_id = p.id and vs.variant_id is null
            ),
            (
              select json_agg(
                json_build_object(
                  'vendor_id', vs.vendor_id,
                  'vendor_name', coalesce(pr.full_name, u.email),
                  'quantity', vs.quantity
                )
                order by coalesce(pr.full_name, u.email)
              )
              from public.vendor_stock vs
              join public.profiles pr on pr.id = vs.vendor_id
              join auth.users u on u.id = vs.vendor_id
              where vs.product_id = p.id
                and vs.variant_id is null
                and vs.quantity > 0
            ),
            (
              select json_agg(
                json_build_object(
                  'warehouse_id', w.id,
                  'code', w.code,
                  'name', w.name,
                  'maps_to_store', w.maps_to_store,
                  'quantity', coalesce(ws.quantity, 0)
                )
                order by w.maps_to_store desc, w.code
              )
              from public.warehouses w
              left join public.warehouse_stock ws
                on ws.warehouse_id = w.id
               and ws.product_id = p.id
               and ws.variant_id is null
              where w.is_active and not w.maps_to_store
            )
          from public.products p
          where p.is_active = true
            and not exists (
              select 1 from public.product_variants pv2 where pv2.product_id = p.id
            )
        ) t
        where t.store_quantity > 0
          or t.physical_quantity > 0
          or coalesce(t.vendor_total, 0) > 0
      ) row
    ), '[]'::json)
  );
end;
$$;

create or replace function public.get_inventory_valuation()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store_qty integer := 0;
  v_store_value numeric := 0;
  v_vendor_qty integer := 0;
  v_vendor_value numeric := 0;
  v_warehouses json;
  v_wh_qty integer := 0;
  v_wh_value numeric := 0;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select
    coalesce(sum(x.qty), 0)::integer,
    coalesce(sum(x.qty * x.cost), 0)
  into v_store_qty, v_store_value
  from (
    select pv.stock as qty, coalesce(p.cost_price, 0) as cost
    from public.products p
    join public.product_variants pv on pv.product_id = p.id
    where p.is_active
    union all
    select p.stock, coalesce(p.cost_price, 0)
    from public.products p
    where p.is_active
      and not exists (
        select 1 from public.product_variants v where v.product_id = p.id
      )
  ) x;

  select
    coalesce(sum(vs.quantity), 0)::integer,
    coalesce(sum(vs.quantity * coalesce(p.cost_price, 0)), 0)
  into v_vendor_qty, v_vendor_value
  from public.vendor_stock vs
  join public.products p on p.id = vs.product_id
  where p.is_active
    and vs.quantity > 0;

  select coalesce(json_agg(row order by row.maps_to_store desc, row.code), '[]'::json)
  into v_warehouses
  from (
    select
      w.id as warehouse_id,
      w.code,
      w.name,
      w.maps_to_store,
      case
        when w.maps_to_store then v_store_qty
        else coalesce((
          select sum(ws.quantity)::integer
          from public.warehouse_stock ws
          join public.products p on p.id = ws.product_id
          where ws.warehouse_id = w.id
            and p.is_active
        ), 0)
      end as quantity,
      case
        when w.maps_to_store then v_store_value
        else coalesce((
          select sum(ws.quantity * coalesce(p.cost_price, 0))
          from public.warehouse_stock ws
          join public.products p on p.id = ws.product_id
          where ws.warehouse_id = w.id
            and p.is_active
        ), 0)
      end as value
    from public.warehouses w
    where w.is_active
  ) row;

  if v_warehouses is null or v_warehouses::text = '[]' then
    v_warehouses := json_build_array(
      json_build_object(
        'warehouse_id', '00000000-0000-0000-0000-000000000001',
        'code', 'TIENDA_ONLINE',
        'name', 'Tienda virtual',
        'maps_to_store', true,
        'quantity', v_store_qty,
        'value', v_store_value
      )
    );
  end if;

  select
    coalesce(sum((wh.quantity)::integer), 0)::integer,
    coalesce(sum((wh.value)::numeric), 0)
  into v_wh_qty, v_wh_value
  from json_to_recordset(v_warehouses) as wh(
    warehouse_id uuid,
    code text,
    name text,
    maps_to_store boolean,
    quantity integer,
    value numeric
  );

  return json_build_object(
    'warehouses', v_warehouses,
    'vendors', json_build_object(
      'quantity', v_vendor_qty,
      'value', v_vendor_value
    ),
    'total_quantity', v_wh_qty + v_vendor_qty,
    'total_value', v_wh_value + v_vendor_value
  );
end;
$$;

grant execute on function public.get_inventory_overview() to authenticated;
grant execute on function public.get_inventory_valuation() to authenticated;
