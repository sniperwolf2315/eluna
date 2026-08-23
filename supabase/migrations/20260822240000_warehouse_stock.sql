-- =============================================================================
-- Stock por bodega.
-- Tienda virtual (maps_to_store) = vitrina online (product_variants.stock).
-- Las demás bodegas = catálogo y control de inventario (no aparecen en la web).
-- NO toca usuarios, colores, tallas ni catálogo de productos.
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

alter table public.inventory_movements
  add column if not exists from_warehouse_id uuid references public.warehouses(id) on delete set null,
  add column if not exists to_warehouse_id uuid references public.warehouses(id) on delete set null;

create or replace function public.warehouse_is_online(p_warehouse_id uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce((
    select w.maps_to_store
    from public.warehouses w
    where w.id = p_warehouse_id
  ), false);
$$;

create or replace function public.apply_warehouse_stock_delta(
  p_warehouse_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_delta integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_qty integer := 0;
begin
  if p_warehouse_id is null then
    raise exception 'warehouse_required';
  end if;
  if p_delta = 0 then
    return;
  end if;

  if p_variant_id is null then
    select id, quantity into v_id, v_qty
    from public.warehouse_stock
    where warehouse_id = p_warehouse_id
      and product_id = p_product_id
      and variant_id is null
    for update;
  else
    select id, quantity into v_id, v_qty
    from public.warehouse_stock
    where warehouse_id = p_warehouse_id
      and product_id = p_product_id
      and variant_id = p_variant_id
    for update;
  end if;

  if not found then
    if p_delta < 0 then
      raise exception 'insufficient_stock';
    end if;
    insert into public.warehouse_stock (warehouse_id, product_id, variant_id, quantity)
    values (p_warehouse_id, p_product_id, p_variant_id, p_delta);
    return;
  end if;

  if v_qty + p_delta < 0 then
    raise exception 'insufficient_stock';
  end if;

  update public.warehouse_stock
  set quantity = v_qty + p_delta, updated_at = now()
  where id = v_id;
end;
$$;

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

create or replace function public.decrement_physical_warehouse_stock(
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_left integer := p_quantity;
  v_take integer;
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'invalid_quantity';
  end if;

  for r in
    select w.id as warehouse_id, ws.quantity
    from public.warehouses w
    join public.warehouse_stock ws
      on ws.warehouse_id = w.id
     and ws.product_id = p_product_id
     and ws.variant_id is not distinct from p_variant_id
    where w.is_active
      and not w.maps_to_store
      and ws.quantity > 0
    order by w.code
  loop
    exit when v_left <= 0;
    v_take := least(r.quantity, v_left);
    perform public.apply_warehouse_stock_delta(r.warehouse_id, p_product_id, p_variant_id, -v_take);
    v_left := v_left - v_take;
  end loop;

  if v_left > 0 then
    raise exception 'insufficient_stock';
  end if;
end;
$$;

create or replace function public.restore_physical_warehouse_stock(
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_warehouse_id uuid;
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'invalid_quantity';
  end if;

  select w.id into v_warehouse_id
  from public.warehouses w
  where w.is_active and not w.maps_to_store
  order by case when w.code = 'BODEGA_PRINCIPAL' then 0 else 1 end, w.code
  limit 1;

  if v_warehouse_id is null then
    raise exception 'no_physical_warehouse';
  end if;

  perform public.apply_warehouse_stock_delta(v_warehouse_id, p_product_id, p_variant_id, p_quantity);
end;
$$;

create or replace function public.get_physical_stock()
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  return coalesce((
    select json_agg(row)
    from (
      select
        ws.product_id,
        ws.variant_id,
        sum(ws.quantity)::integer as quantity
      from public.warehouse_stock ws
      join public.warehouses w on w.id = ws.warehouse_id
      where w.is_active and not w.maps_to_store
      group by ws.product_id, ws.variant_id
    ) row
  ), '[]'::json);
end;
$$;

drop function if exists public.apply_inventory_entry(
  public.inventory_movement_kind, uuid, uuid, integer,
  public.inventory_location, uuid, numeric, text
);

create or replace function public.apply_inventory_entry(
  p_kind public.inventory_movement_kind,
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer,
  p_location public.inventory_location default 'store',
  p_vendor_id uuid default null,
  p_unit_cost numeric default null,
  p_notes text default null,
  p_warehouse_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := gen_random_uuid();
  v_name text;
  v_size text := '';
  v_color text := '';
  v_inbound boolean;
  v_from public.inventory_location;
  v_to public.inventory_location;
  v_warehouse_id uuid := p_warehouse_id;
  v_online boolean := false;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'invalid_quantity';
  end if;

  if p_kind not in (
    'entrada_inicial', 'compra', 'ajuste_positivo',
    'ajuste_negativo', 'perdida', 'dano', 'obsequio', 'consumo_interno'
  ) then
    raise exception 'invalid_movement_kind';
  end if;

  v_inbound := p_kind in ('entrada_inicial', 'compra', 'ajuste_positivo');

  if p_location = 'vendor' then
    if p_vendor_id is null then
      raise exception 'to_vendor_required';
    end if;
    if not exists (select 1 from public.profiles where id = p_vendor_id and is_vendor) then
      raise exception 'not_a_vendor';
    end if;
  elsif p_location <> 'store' then
    raise exception 'invalid_location';
  else
    if v_warehouse_id is null then
      select id into v_warehouse_id
      from public.warehouses
      where maps_to_store and is_active
      order by code
      limit 1;
    end if;
    if v_warehouse_id is null then
      raise exception 'warehouse_required';
    end if;
    v_online := public.warehouse_is_online(v_warehouse_id);
  end if;

  select name into v_name from public.products where id = p_product_id;
  if not found then
    raise exception 'product_not_found';
  end if;

  if p_variant_id is not null then
    select coalesce(size_label, ''), coalesce(color_label, '')
    into v_size, v_color
    from public.product_variants
    where id = p_variant_id and product_id = p_product_id;
    if not found then
      raise exception 'variant_not_found';
    end if;
  end if;

  if v_inbound then
    v_from := 'external';
    v_to := p_location;
    if p_location = 'store' then
      if v_online then
        perform public.restore_stock_for_line(p_product_id, p_variant_id, p_quantity);
      else
        perform public.apply_warehouse_stock_delta(v_warehouse_id, p_product_id, p_variant_id, p_quantity);
      end if;
    else
      perform public.restore_vendor_stock(p_vendor_id, p_product_id, p_variant_id, p_quantity);
    end if;
  else
    v_from := p_location;
    v_to := 'external';
    if p_location = 'store' then
      if v_online then
        perform public.decrement_stock_for_line(p_product_id, p_variant_id, p_quantity);
      else
        perform public.apply_warehouse_stock_delta(v_warehouse_id, p_product_id, p_variant_id, -p_quantity);
      end if;
    else
      perform public.decrement_vendor_stock(p_vendor_id, p_product_id, p_variant_id, p_quantity);
    end if;
  end if;

  insert into public.inventory_movements (
    id, product_id, variant_id, quantity,
    from_location, from_vendor_id, to_location, to_vendor_id,
    product_name, size_label, color_label, notes, created_by,
    movement_kind, unit_cost, from_warehouse_id, to_warehouse_id
  ) values (
    v_id, p_product_id, p_variant_id, p_quantity,
    v_from,
    case when v_from = 'vendor' then p_vendor_id else null end,
    v_to,
    case when v_to = 'vendor' then p_vendor_id else null end,
    v_name, v_size, v_color, nullif(trim(p_notes), ''), auth.uid(),
    p_kind, p_unit_cost,
    case when v_from = 'store' then v_warehouse_id else null end,
    case when v_to = 'store' then v_warehouse_id else null end
  );

  return v_id;
end;
$$;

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
            p.stock,
            public.physical_warehouse_quantity(p.id, null),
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

drop function if exists public.transfer_inventory(
  uuid, uuid, integer, public.inventory_location, uuid,
  public.inventory_location, uuid, text
);

create or replace function public.transfer_inventory(
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer,
  p_from_location public.inventory_location,
  p_from_vendor_id uuid,
  p_to_location public.inventory_location,
  p_to_vendor_id uuid,
  p_notes text default null,
  p_from_warehouse_id uuid default null,
  p_to_warehouse_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_movement_id uuid := gen_random_uuid();
  v_product_name text;
  v_size_label text := '';
  v_color_label text := '';
  v_is_vendor_from boolean;
  v_is_vendor_to boolean;
  v_from_warehouse uuid := p_from_warehouse_id;
  v_to_warehouse uuid := p_to_warehouse_id;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'invalid_quantity';
  end if;

  if p_from_location = p_to_location
    and p_from_vendor_id is not distinct from p_to_vendor_id
    and v_from_warehouse is not distinct from v_to_warehouse then
    raise exception 'same_location';
  end if;

  if p_from_location = 'vendor' and p_from_vendor_id is null then
    raise exception 'from_vendor_required';
  end if;

  if p_to_location = 'vendor' and p_to_vendor_id is null then
    raise exception 'to_vendor_required';
  end if;

  if p_from_location = 'store' then
    if v_from_warehouse is null then
      select id into v_from_warehouse from public.warehouses
      where maps_to_store and is_active order by code limit 1;
    end if;
    if v_from_warehouse is null then
      raise exception 'warehouse_required';
    end if;
  else
    v_from_warehouse := null;
  end if;

  if p_to_location = 'store' then
    if v_to_warehouse is null then
      select id into v_to_warehouse from public.warehouses
      where maps_to_store and is_active order by code limit 1;
    end if;
    if v_to_warehouse is null then
      raise exception 'warehouse_required';
    end if;
  else
    v_to_warehouse := null;
  end if;

  select p.name into v_product_name
  from public.products p
  where p.id = p_product_id and p.is_active = true;
  if not found then
    raise exception 'product_not_found';
  end if;

  if p_variant_id is not null then
    select coalesce(pv.size_label, ''), coalesce(pv.color_label, '')
    into v_size_label, v_color_label
    from public.product_variants pv
    where pv.id = p_variant_id and pv.product_id = p_product_id;
    if not found then
      raise exception 'variant_not_found';
    end if;
  end if;

  if p_from_location = 'vendor' then
    select coalesce(is_vendor, false) into v_is_vendor_from
    from public.profiles where id = p_from_vendor_id;
    if not v_is_vendor_from then
      raise exception 'not_a_vendor';
    end if;
    perform public.decrement_vendor_stock(p_from_vendor_id, p_product_id, p_variant_id, p_quantity);
  elsif public.warehouse_is_online(v_from_warehouse) then
    perform public.decrement_stock_for_line(p_product_id, p_variant_id, p_quantity);
  else
    perform public.apply_warehouse_stock_delta(v_from_warehouse, p_product_id, p_variant_id, -p_quantity);
  end if;

  if p_to_location = 'vendor' then
    select coalesce(is_vendor, false) into v_is_vendor_to
    from public.profiles where id = p_to_vendor_id;
    if not v_is_vendor_to then
      raise exception 'not_a_vendor';
    end if;
    perform public.restore_vendor_stock(p_to_vendor_id, p_product_id, p_variant_id, p_quantity);
  elsif public.warehouse_is_online(v_to_warehouse) then
    perform public.restore_stock_for_line(p_product_id, p_variant_id, p_quantity);
  else
    perform public.apply_warehouse_stock_delta(v_to_warehouse, p_product_id, p_variant_id, p_quantity);
  end if;

  insert into public.inventory_movements (
    id, product_id, variant_id, quantity,
    from_location, from_vendor_id,
    to_location, to_vendor_id,
    product_name, size_label, color_label,
    notes, created_by, movement_kind,
    from_warehouse_id, to_warehouse_id
  ) values (
    v_movement_id, p_product_id, p_variant_id, p_quantity,
    p_from_location, p_from_vendor_id,
    p_to_location, p_to_vendor_id,
    v_product_name, v_size_label, v_color_label,
    nullif(trim(p_notes), ''), auth.uid(), 'traslado',
    v_from_warehouse, v_to_warehouse
  );

  return v_movement_id;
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
        public.physical_warehouse_quantity(p.id, pv.id) as store_quantity,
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
          public.physical_warehouse_quantity(p.id, pv.id) > 0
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
        public.physical_warehouse_quantity(p.id, null) as store_quantity,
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
          public.physical_warehouse_quantity(p.id, null) > 0
          or coalesce(vs.quantity, 0) > 0
          or coalesce(pend.pending_quantity, 0) > 0
        )
    ) row
  ), '[]'::json);
end;
$$;

grant execute on function public.warehouse_is_online(uuid) to authenticated;
grant execute on function public.apply_warehouse_stock_delta(uuid, uuid, uuid, integer) to authenticated;
grant execute on function public.physical_warehouse_quantity(uuid, uuid) to authenticated;
grant execute on function public.decrement_physical_warehouse_stock(uuid, uuid, integer) to authenticated;
grant execute on function public.restore_physical_warehouse_stock(uuid, uuid, integer) to authenticated;
grant execute on function public.get_physical_stock() to authenticated;
grant execute on function public.apply_inventory_entry(
  public.inventory_movement_kind, uuid, uuid, integer,
  public.inventory_location, uuid, numeric, text, uuid
) to authenticated;
grant execute on function public.get_inventory_overview() to authenticated;
grant execute on function public.transfer_inventory(
  uuid, uuid, integer, public.inventory_location, uuid,
  public.inventory_location, uuid, text, uuid, uuid
) to authenticated;
grant execute on function public.get_vendor_catalog_inventory(uuid) to authenticated;
