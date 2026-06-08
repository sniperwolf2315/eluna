-- Vendedores: ver inventario tienda virtual + físico; venta descuenta del origen elegido
-- npx supabase db query -f supabase/migrations/20260613120000_vendor_dual_stock_source.sql --linked

do $$ begin
  create type public.vendor_stock_source as enum ('store', 'vendor');
exception when duplicate_object then null;
end $$;

alter table public.vendor_sale_items
  add column if not exists stock_source public.vendor_stock_source not null default 'vendor';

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
      'vendor'::public.vendor_stock_source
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
    );

    if v_stock_source = 'store' then
      perform public.decrement_stock_for_line(v_product_id, v_variant_id, v_qty);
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

create or replace function public.cancel_vendor_sale(p_sale_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_status public.vendor_sale_status;
  v_vendor_id uuid;
  v_applied boolean;
begin
  select status, vendor_id, inventory_applied
  into v_status, v_vendor_id, v_applied
  from public.vendor_sales
  where id = p_sale_id
  for update;

  if not found then
    raise exception 'sale_not_found';
  end if;

  if v_status <> 'apartado' then
    raise exception 'invalid_status';
  end if;

  if not public.is_admin() and (not public.is_vendor() or v_vendor_id <> auth.uid()) then
    raise exception 'forbidden';
  end if;

  if v_applied then
    for r in
      select product_id, variant_id, quantity, stock_source
      from public.vendor_sale_items
      where vendor_sale_id = p_sale_id
    loop
      if r.stock_source = 'store' then
        perform public.restore_stock_for_line(r.product_id, r.variant_id, r.quantity);
      else
        perform public.restore_vendor_stock(
          v_vendor_id, r.product_id, r.variant_id, r.quantity
        );
      end if;
    end loop;
  end if;

  update public.vendor_sales
  set status = 'cancelado', inventory_applied = false
  where id = p_sale_id;
end;
$$;

create or replace function public.get_vendor_sales_for_staff()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  result json;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  select coalesce(
    json_agg(row order by row.created_at desc),
    '[]'::json
  )
  into result
  from (
    select
      vs.id,
      vs.vendor_id,
      vs.status,
      vs.customer_name,
      vs.customer_phone,
      vs.notes,
      vs.subtotal,
      vs.total,
      vs.confirmed_by,
      vs.confirmed_at,
      vs.inventory_applied,
      vs.created_at,
      vs.updated_at,
      coalesce(p.full_name, u.email) as vendor_name,
      coalesce(
        (
          select json_agg(
            json_build_object(
              'id', vsi.id,
              'product_id', vsi.product_id,
              'variant_id', vsi.variant_id,
              'size_label', vsi.size_label,
              'color_label', vsi.color_label,
              'product_name', vsi.product_name,
              'unit_price', vsi.unit_price,
              'retail_price', vsi.retail_price,
              'quantity', vsi.quantity,
              'line_total', vsi.line_total,
              'stock_source', vsi.stock_source
            )
            order by vsi.product_name
          )
          from public.vendor_sale_items vsi
          where vsi.vendor_sale_id = vs.id
        ),
        '[]'::json
      ) as items
    from public.vendor_sales vs
    left join public.profiles p on p.id = vs.vendor_id
    left join auth.users u on u.id = vs.vendor_id
    where public.is_admin() or vs.vendor_id = auth.uid()
  ) row;

  return result;
end;
$$;

-- Catálogo con stock tienda virtual + inventario físico del vendedor
create or replace function public.get_vendor_catalog_inventory(p_vendor_id uuid default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendor_id uuid;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  if public.is_vendor() then
    v_vendor_id := auth.uid();
  elsif public.is_admin() then
    v_vendor_id := p_vendor_id;
    if v_vendor_id is null then
      raise exception 'vendor_required';
    end if;
  else
    raise exception 'forbidden';
  end if;

  return coalesce((
    select json_agg(row order by row.product_name, row.size_label, row.color_label)
    from (
      -- Productos con variantes (talla/color)
      select
        p.id as product_id,
        pv.id as variant_id,
        coalesce(pv.size_label, '') as size_label,
        coalesce(pv.color_label, '') as color_label,
        p.name as product_name,
        p.slug as product_slug,
        coalesce(p.vendor_price, p.price) as unit_cost,
        pv.stock as store_quantity,
        coalesce(vs.quantity, 0) as vendor_quantity,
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
      where p.is_active = true
        and (
          pv.stock > 0
          or coalesce(vs.quantity, 0) > 0
        )

      union all

      -- Productos sin variantes (stock en products.stock)
      select
        p.id as product_id,
        null::uuid as variant_id,
        '' as size_label,
        '' as color_label,
        p.name as product_name,
        p.slug as product_slug,
        coalesce(p.vendor_price, p.price) as unit_cost,
        p.stock as store_quantity,
        coalesce(vs.quantity, 0) as vendor_quantity,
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
      where p.is_active = true
        and not exists (
          select 1 from public.product_variants pv2 where pv2.product_id = p.id
        )
        and (
          p.stock > 0
          or coalesce(vs.quantity, 0) > 0
        )
    ) row
  ), '[]'::json);
end;
$$;

grant execute on function public.get_vendor_catalog_inventory(uuid) to authenticated;
