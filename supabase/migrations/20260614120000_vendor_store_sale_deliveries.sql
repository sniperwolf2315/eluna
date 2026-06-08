-- Venta desde tienda virtual: descuenta stock online y crea entrega física pendiente al vendedor.
-- Venta desde inventario físico: descuenta vendor_stock directamente.
-- npx supabase db query -f supabase/migrations/20260614120000_vendor_store_sale_deliveries.sql --linked

do $$ begin
  create type public.vendor_stock_source as enum ('store', 'vendor');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.vendor_delivery_status as enum ('pendiente', 'entregado', 'cancelado');
exception when duplicate_object then null;
end $$;

alter table public.vendor_sale_items
  add column if not exists stock_source public.vendor_stock_source not null default 'vendor';

create table if not exists public.vendor_physical_deliveries (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references auth.users(id) on delete restrict,
  vendor_sale_id uuid not null references public.vendor_sales(id) on delete cascade,
  vendor_sale_item_id uuid not null references public.vendor_sale_items(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  variant_id uuid references public.product_variants(id) on delete set null,
  quantity integer not null check (quantity > 0),
  unit_cost numeric(12, 2) not null check (unit_cost >= 0),
  status public.vendor_delivery_status not null default 'pendiente',
  notes text,
  delivered_by uuid references auth.users(id) on delete set null,
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_vendor_physical_deliveries_status
  on public.vendor_physical_deliveries(status, created_at desc);
create index if not exists idx_vendor_physical_deliveries_vendor
  on public.vendor_physical_deliveries(vendor_id, status);

alter table public.vendor_physical_deliveries enable row level security;

drop policy if exists "vendor_deliveries_admin_all" on public.vendor_physical_deliveries;
drop policy if exists "vendor_deliveries_vendor_select_own" on public.vendor_physical_deliveries;

create policy "vendor_deliveries_admin_all"
  on public.vendor_physical_deliveries for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "vendor_deliveries_vendor_select_own"
  on public.vendor_physical_deliveries for select to authenticated
  using (public.is_vendor() and vendor_id = auth.uid());

-- Acredita inventario físico y deuda en cartera (reutilizado en entrega)
create or replace function public.credit_vendor_stock_line(
  p_vendor_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer,
  p_unit_cost numeric,
  p_reference_id uuid,
  p_description text,
  p_check_credit boolean default true
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line_total numeric(12, 2);
  v_balance numeric(12, 2);
  v_credit_limit numeric(12, 2);
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'invalid_quantity';
  end if;

  v_line_total := p_unit_cost * p_quantity;
  perform public.ensure_vendor_account(p_vendor_id);

  if p_check_credit then
    select balance_owed, credit_limit
    into v_balance, v_credit_limit
    from public.vendor_accounts
    where vendor_id = p_vendor_id
    for update;

    if v_credit_limit is not null and (v_balance + v_line_total) > v_credit_limit then
      raise exception 'credit_limit_exceeded';
    end if;
  end if;

  update public.vendor_stock
  set quantity = quantity + p_quantity,
      unit_cost = p_unit_cost
  where vendor_id = p_vendor_id
    and product_id = p_product_id
    and (
      (variant_id is null and p_variant_id is null)
      or variant_id = p_variant_id
    );

  if not found then
    insert into public.vendor_stock (vendor_id, product_id, variant_id, quantity, unit_cost)
    values (p_vendor_id, p_product_id, p_variant_id, p_quantity, p_unit_cost);
  end if;

  perform public.add_vendor_ledger_entry(
    p_vendor_id,
    'asignacion',
    v_line_total,
    p_reference_id,
    p_description
  );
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

create or replace function public.cancel_vendor_sale(p_sale_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  d record;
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
      select id, product_id, variant_id, quantity, stock_source
      from public.vendor_sale_items
      where vendor_sale_id = p_sale_id
    loop
      if r.stock_source = 'store' then
        perform public.restore_stock_for_line(r.product_id, r.variant_id, r.quantity);

        for d in
          select id, status
          from public.vendor_physical_deliveries
          where vendor_sale_item_id = r.id
            and status <> 'cancelado'
        loop
          if d.status = 'entregado' then
            perform public.decrement_vendor_stock(
              v_vendor_id, r.product_id, r.variant_id, r.quantity
            );
          end if;

          update public.vendor_physical_deliveries
          set status = 'cancelado'
          where id = d.id;
        end loop;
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

create or replace function public.deliver_vendor_physical_stock(
  p_delivery_id uuid,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.vendor_physical_deliveries%rowtype;
  v_product_name text;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select * into d
  from public.vendor_physical_deliveries
  where id = p_delivery_id
  for update;

  if not found then
    raise exception 'delivery_not_found';
  end if;

  if d.status <> 'pendiente' then
    raise exception 'invalid_delivery_status';
  end if;

  select name into v_product_name from public.products where id = d.product_id;

  perform public.credit_vendor_stock_line(
    d.vendor_id,
    d.product_id,
    d.variant_id,
    d.quantity,
    d.unit_cost,
    d.id,
    coalesce(
      nullif(trim(p_notes), ''),
      'Entrega física: ' || coalesce(v_product_name, 'producto') || ' × ' || d.quantity
    ),
    true
  );

  update public.vendor_physical_deliveries
  set status = 'entregado',
      delivered_by = auth.uid(),
      delivered_at = now(),
      notes = coalesce(nullif(trim(p_notes), ''), notes)
  where id = p_delivery_id;
end;
$$;

create or replace function public.get_vendor_sales_for_staff()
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
    select json_agg(row order by row.created_at desc)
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
    ) row
  ), '[]'::json);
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
          pv.stock > 0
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
        p.stock as store_quantity,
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
          p.stock > 0
          or coalesce(vs.quantity, 0) > 0
          or coalesce(pend.pending_quantity, 0) > 0
        )
    ) row
  ), '[]'::json);
end;
$$;

create or replace function public.get_vendor_physical_deliveries(
  p_vendor_id uuid default null,
  p_status public.vendor_delivery_status default 'pendiente'
)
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
  else
    raise exception 'forbidden';
  end if;

  return coalesce((
    select json_agg(row order by row.created_at desc)
    from (
      select
        vpd.id,
        vpd.vendor_id,
        coalesce(pr.full_name, u.email) as vendor_name,
        vpd.vendor_sale_id,
        vpd.product_id,
        vpd.variant_id,
        vpd.quantity,
        vpd.unit_cost,
        vpd.status,
        vpd.notes,
        vpd.created_at,
        vpd.delivered_at,
        p.name as product_name,
        coalesce(pv.size_label, '') as size_label,
        coalesce(pv.color_label, '') as color_label,
        vs.customer_name,
        vs.customer_phone
      from public.vendor_physical_deliveries vpd
      join public.vendor_sales vs on vs.id = vpd.vendor_sale_id
      join public.products p on p.id = vpd.product_id
      left join public.product_variants pv on pv.id = vpd.variant_id
      left join public.profiles pr on pr.id = vpd.vendor_id
      left join auth.users u on u.id = vpd.vendor_id
      where (p_status is null or vpd.status = p_status)
        and (v_vendor_id is null or vpd.vendor_id = v_vendor_id)
    ) row
  ), '[]'::json);
end;
$$;

grant execute on function public.credit_vendor_stock_line(uuid, uuid, uuid, integer, numeric, uuid, text, boolean) to authenticated;
grant execute on function public.deliver_vendor_physical_stock(uuid, text) to authenticated;
grant execute on function public.get_vendor_catalog_inventory(uuid) to authenticated;
grant execute on function public.get_vendor_physical_deliveries(uuid, public.vendor_delivery_status) to authenticated;
