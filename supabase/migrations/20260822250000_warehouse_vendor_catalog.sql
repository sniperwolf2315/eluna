-- =============================================================================
-- Bodega-catálogo: el admin marca qué vendedores ven cada bodega.
-- Si ninguna bodega está marcada como catálogo, el comportamiento actual no cambia.
-- NO toca usuarios, colores, tallas ni productos.
-- =============================================================================

do $$
begin
  if to_regclass('public.warehouses') is null then
    raise exception 'Falta public.warehouses. Aplica antes 20260822160000_erp_foundation.sql';
  end if;
end $$;

alter table public.warehouses
  add column if not exists serves_as_catalog boolean not null default false;

comment on column public.warehouses.serves_as_catalog is
  'Si es true, esta bodega es catálogo para vendedores. Solo los vendedores tildados la ven.';

create table if not exists public.warehouse_vendor_visibility (
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  vendor_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (warehouse_id, vendor_id)
);

create index if not exists warehouse_vendor_visibility_vendor_idx
  on public.warehouse_vendor_visibility (vendor_id);

alter table public.warehouse_vendor_visibility enable row level security;

drop policy if exists "warehouse_vendor_visibility_admin_all" on public.warehouse_vendor_visibility;
create policy "warehouse_vendor_visibility_admin_all"
  on public.warehouse_vendor_visibility for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- True si no hay catálogos (todos siguen viendo el catálogo compartido)
-- o si el vendedor está tildado en al menos una bodega-catálogo activa.
create or replace function public.vendor_has_catalog_access(p_vendor_id uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select
    not exists (
      select 1
      from public.warehouses w
      where w.is_active
        and w.serves_as_catalog
    )
    or exists (
      select 1
      from public.warehouse_vendor_visibility v
      join public.warehouses w on w.id = v.warehouse_id
      where v.vendor_id = p_vendor_id
        and w.is_active
        and w.serves_as_catalog
    );
$$;

create or replace function public.vendor_catalog_quantity(
  p_vendor_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_online_fallback integer
)
returns integer
language plpgsql
stable
set search_path = public
as $$
declare
  v_has_catalogs boolean;
  v_qty integer := 0;
begin
  select exists (
    select 1 from public.warehouses
    where is_active and serves_as_catalog
  ) into v_has_catalogs;

  if not v_has_catalogs then
    if to_regclass('public.warehouse_stock') is not null then
      select coalesce(sum(ws.quantity), 0)::integer into v_qty
      from public.warehouse_stock ws
      join public.warehouses w on w.id = ws.warehouse_id
      where w.is_active
        and not w.maps_to_store
        and ws.product_id = p_product_id
        and ws.variant_id is not distinct from p_variant_id;
      return v_qty;
    end if;
    return coalesce(p_online_fallback, 0);
  end if;

  if p_vendor_id is null or not public.vendor_has_catalog_access(p_vendor_id) then
    return 0;
  end if;

  if to_regclass('public.warehouse_stock') is not null then
    select coalesce(sum(ws.quantity), 0)::integer into v_qty
    from public.warehouse_stock ws
    join public.warehouses w on w.id = ws.warehouse_id
    join public.warehouse_vendor_visibility v
      on v.warehouse_id = w.id
     and v.vendor_id = p_vendor_id
    where w.is_active
      and w.serves_as_catalog
      and ws.product_id = p_product_id
      and ws.variant_id is not distinct from p_variant_id;
    return v_qty;
  end if;

  return coalesce(p_online_fallback, 0);
end;
$$;

create or replace function public.get_warehouse_vendor_visibility()
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  return coalesce((
    select json_agg(row order by row.code)
    from (
      select
        w.id as warehouse_id,
        w.code,
        coalesce((
          select json_agg(v.vendor_id order by v.vendor_id)
          from public.warehouse_vendor_visibility v
          where v.warehouse_id = w.id
        ), '[]'::json) as vendor_ids
      from public.warehouses w
    ) row
  ), '[]'::json);
end;
$$;

create or replace function public.save_warehouse_vendor_visibility(
  p_warehouse_id uuid,
  p_serves_as_catalog boolean,
  p_vendor_ids uuid[]
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind public.warehouse_kind;
  v_ids uuid[] := coalesce(p_vendor_ids, '{}');
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select kind into v_kind
  from public.warehouses
  where id = p_warehouse_id;

  if not found then
    raise exception 'warehouse_not_found';
  end if;

  if v_kind is distinct from 'physical' then
    p_serves_as_catalog := false;
    v_ids := '{}';
  end if;

  update public.warehouses
  set serves_as_catalog = coalesce(p_serves_as_catalog, false)
  where id = p_warehouse_id;

  delete from public.warehouse_vendor_visibility
  where warehouse_id = p_warehouse_id;

  if coalesce(p_serves_as_catalog, false) and array_length(v_ids, 1) is not null then
    insert into public.warehouse_vendor_visibility (warehouse_id, vendor_id)
    select p_warehouse_id, p.id
    from public.profiles p
    where p.id = any (v_ids)
      and p.is_vendor = true
    on conflict do nothing;
  end if;

  return public.get_warehouse_vendor_visibility();
end;
$$;

create or replace function public.get_vendor_catalog_inventory(p_vendor_id uuid default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendor_id uuid;
begin
  v_vendor_id := public.resolve_staff_vendor_id(p_vendor_id);

  return coalesce((
    select json_agg(row order by row.product_name, row.size_label, row.color_label)
    from (
      select
        p.id as product_id,
        pv.id as variant_id,
        coalesce(pv.size_label, '') as size_label,
        coalesce(pv.color_label, '') as color_label,
        p.name as product_name,
        p.slug as product_slug,
        coalesce(p.vendor_price, p.price) as unit_cost,
        cat.store_quantity,
        coalesce(vs.quantity, 0) as vendor_quantity,
        coalesce(pend.pending_quantity, 0) as pending_delivery_quantity,
        (
          select pi.url
          from public.product_images pi
          where pi.product_id = p.id
          order by pi.is_primary desc, pi.sort_order
          limit 1
        ) as image_url
      from public.products p
      join public.product_variants pv on pv.product_id = p.id
      cross join lateral (
        select public.vendor_catalog_quantity(v_vendor_id, p.id, pv.id, pv.stock) as store_quantity
      ) cat
      left join public.vendor_stock vs
        on vs.vendor_id = v_vendor_id
        and vs.product_id = p.id
        and vs.variant_id = pv.id
      left join lateral (
        select sum(vpd.quantity) as pending_quantity
        from public.vendor_physical_deliveries vpd
        where vpd.vendor_id = v_vendor_id
          and vpd.product_id = p.id
          and vpd.variant_id = pv.id
          and vpd.status = 'pendiente'
      ) pend on true
      where p.is_active = true
        and (
          cat.store_quantity > 0
          or coalesce(vs.quantity, 0) > 0
          or coalesce(pend.pending_quantity, 0) > 0
        )

      union all

      select
        p.id as product_id,
        null::uuid as variant_id,
        '' as size_label,
        '' as color_label,
        p.name as product_name,
        p.slug as product_slug,
        coalesce(p.vendor_price, p.price) as unit_cost,
        cat.store_quantity,
        coalesce(vs.quantity, 0) as vendor_quantity,
        coalesce(pend.pending_quantity, 0) as pending_delivery_quantity,
        (
          select pi.url
          from public.product_images pi
          where pi.product_id = p.id
          order by pi.is_primary desc, pi.sort_order
          limit 1
        ) as image_url
      from public.products p
      cross join lateral (
        select public.vendor_catalog_quantity(v_vendor_id, p.id, null, p.stock) as store_quantity
      ) cat
      left join public.vendor_stock vs
        on vs.vendor_id = v_vendor_id
        and vs.product_id = p.id
        and vs.variant_id is null
      left join lateral (
        select sum(vpd.quantity) as pending_quantity
        from public.vendor_physical_deliveries vpd
        where vpd.vendor_id = v_vendor_id
          and vpd.product_id = p.id
          and vpd.variant_id is null
          and vpd.status = 'pendiente'
      ) pend on true
      where p.is_active = true
        and not exists (
          select 1 from public.product_variants pv2 where pv2.product_id = p.id
        )
        and (
          cat.store_quantity > 0
          or coalesce(vs.quantity, 0) > 0
          or coalesce(pend.pending_quantity, 0) > 0
        )
    ) row
  ), '[]'::json);
end;
$$;

create or replace function public.create_vendor_sale_apartado(
  p_sale_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_notes text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  v_product_id uuid;
  v_variant_id uuid;
  v_qty integer;
  v_vendor_price numeric(12, 2);
  v_retail_price numeric(12, 2);
  v_product_name text;
  v_subtotal numeric(12, 2) := 0;
  v_line_total numeric(12, 2);
  v_vendor_id uuid := auth.uid();
  v_stock_source public.vendor_stock_source;
  v_item_id uuid;
begin
  if not public.is_vendor() then
    raise exception 'forbidden';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_sale';
  end if;

  insert into public.vendor_sales (
    id, vendor_id, status, customer_name, customer_phone, notes,
    subtotal, total, inventory_applied
  ) values (
    p_sale_id, v_vendor_id, 'apartado',
    nullif(trim(p_customer_name), ''),
    nullif(trim(p_customer_phone), ''),
    nullif(trim(p_notes), ''),
    0, 0, false
  );

  for item in select * from jsonb_array_elements(p_items) loop
    v_product_id := (item->>'product_id')::uuid;
    v_variant_id := nullif(item->>'variant_id', '')::uuid;
    v_qty := (item->>'quantity')::integer;
    v_stock_source := coalesce(
      nullif(item->>'stock_source', '')::public.vendor_stock_source,
      'store'::public.vendor_stock_source
    );

    if v_qty is null or v_qty <= 0 then
      raise exception 'invalid_quantity';
    end if;

    select
      p.name,
      p.price,
      coalesce(p.vendor_price, p.price)
    into v_product_name, v_retail_price, v_vendor_price
    from public.products p
    where p.id = v_product_id and p.is_active = true;

    if not found then
      raise exception 'product_not_found';
    end if;

    if v_stock_source = 'store' and not public.vendor_has_catalog_access(v_vendor_id) then
      raise exception 'catalog_not_enabled';
    end if;

    v_line_total := v_vendor_price * v_qty;
    v_subtotal := v_subtotal + v_line_total;

    insert into public.vendor_sale_items (
      vendor_sale_id, product_id, variant_id, size_label, color_label,
      product_name, unit_price, retail_price, quantity, line_total, stock_source
    ) values (
      p_sale_id,
      v_product_id,
      v_variant_id,
      nullif(item->>'size_label', ''),
      nullif(item->>'color_label', ''),
      coalesce(nullif(item->>'product_name', ''), v_product_name),
      v_vendor_price,
      v_retail_price,
      v_qty,
      v_line_total,
      v_stock_source
    )
    returning id into v_item_id;

    if v_stock_source = 'store' then
      perform public.decrement_stock_for_line(v_product_id, v_variant_id, v_qty);
      insert into public.vendor_physical_deliveries (
        vendor_id, vendor_sale_id, vendor_sale_item_id,
        product_id, variant_id, quantity, unit_cost, notes
      ) values (
        v_vendor_id, p_sale_id, v_item_id,
        v_product_id, v_variant_id, v_qty, v_vendor_price,
        coalesce(
          nullif(trim(p_notes), ''),
          'Entrega pendiente por venta apartada'
        )
      );
    else
      perform public.decrement_vendor_stock(v_vendor_id, v_product_id, v_variant_id, v_qty);
    end if;
  end loop;

  update public.vendor_sales
  set subtotal = v_subtotal, total = v_subtotal, inventory_applied = true
  where id = p_sale_id;

  return p_sale_id;
end;
$$;

grant execute on function public.vendor_has_catalog_access(uuid) to authenticated;
grant execute on function public.vendor_catalog_quantity(uuid, uuid, uuid, integer) to authenticated;
grant execute on function public.get_warehouse_vendor_visibility() to authenticated;
grant execute on function public.save_warehouse_vendor_visibility(uuid, boolean, uuid[]) to authenticated;
grant execute on function public.get_vendor_catalog_inventory(uuid) to authenticated;
grant execute on function public.create_vendor_sale_apartado(uuid, text, text, text, jsonb) to authenticated;
