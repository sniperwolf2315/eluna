-- =============================================================================
-- Origen de bodega al entregar a vendedor.
-- Sale de una bodega, queda en custodia y, si se devuelve, regresa a esa bodega.
-- NO toca usuarios, colores, tallas ni catálogo.
-- =============================================================================

create table if not exists public.vendor_stock_origins (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  quantity integer not null default 0 check (quantity >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists vendor_stock_origins_lot_uidx
  on public.vendor_stock_origins (
    vendor_id,
    product_id,
    warehouse_id,
    coalesce(variant_id, '00000000-0000-0000-0000-000000000000')
  );

create index if not exists vendor_stock_origins_vendor_idx
  on public.vendor_stock_origins (vendor_id, product_id);

alter table public.vendor_stock_origins enable row level security;

drop policy if exists "vendor_stock_origins_admin_all" on public.vendor_stock_origins;
drop policy if exists "vendor_stock_origins_staff_select" on public.vendor_stock_origins;

create policy "vendor_stock_origins_admin_all"
  on public.vendor_stock_origins for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "vendor_stock_origins_staff_select"
  on public.vendor_stock_origins for select to authenticated
  using (public.is_staff());

alter table public.vendor_physical_deliveries
  add column if not exists source_warehouse_id uuid references public.warehouses(id) on delete set null;

create or replace function public.release_stock_from_warehouse(
  p_warehouse_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.warehouse_is_online(p_warehouse_id) then
    perform public.decrement_stock_for_line(p_product_id, p_variant_id, p_quantity);
  else
    perform public.apply_warehouse_stock_delta(p_warehouse_id, p_product_id, p_variant_id, -p_quantity);
  end if;
end;
$$;

create or replace function public.load_stock_into_warehouse(
  p_warehouse_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.warehouse_is_online(p_warehouse_id) then
    perform public.restore_stock_for_line(p_product_id, p_variant_id, p_quantity);
  else
    perform public.apply_warehouse_stock_delta(p_warehouse_id, p_product_id, p_variant_id, p_quantity);
  end if;
end;
$$;

create or replace function public.default_physical_warehouse_id()
returns uuid
language sql
stable
set search_path = public
as $$
  select w.id
  from public.warehouses w
  where w.is_active and not w.maps_to_store
  order by case when w.code = 'BODEGA_PRINCIPAL' then 0 else 1 end, w.code
  limit 1;
$$;

create or replace function public.credit_vendor_origin(
  p_vendor_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_warehouse_id uuid,
  p_quantity integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_warehouse_id is null or p_quantity is null or p_quantity <= 0 then
    return;
  end if;

  if p_variant_id is null then
    select id into v_id
    from public.vendor_stock_origins
    where vendor_id = p_vendor_id
      and product_id = p_product_id
      and warehouse_id = p_warehouse_id
      and variant_id is null
    for update;
  else
    select id into v_id
    from public.vendor_stock_origins
    where vendor_id = p_vendor_id
      and product_id = p_product_id
      and warehouse_id = p_warehouse_id
      and variant_id = p_variant_id
    for update;
  end if;

  if v_id is null then
    insert into public.vendor_stock_origins (
      vendor_id, product_id, variant_id, warehouse_id, quantity
    ) values (
      p_vendor_id, p_product_id, p_variant_id, p_warehouse_id, p_quantity
    );
  else
    update public.vendor_stock_origins
    set quantity = quantity + p_quantity, updated_at = now()
    where id = v_id;
  end if;
end;
$$;

-- Lotes que se venden (no regresan a bodega).
create or replace function public.consume_vendor_origins(
  p_vendor_id uuid,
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
    return;
  end if;

  for r in
    select id, quantity
    from public.vendor_stock_origins
    where vendor_id = p_vendor_id
      and product_id = p_product_id
      and variant_id is not distinct from p_variant_id
      and quantity > 0
    order by created_at, id
    for update
  loop
    exit when v_left <= 0;
    v_take := least(r.quantity, v_left);
    update public.vendor_stock_origins
    set quantity = quantity - v_take, updated_at = now()
    where id = r.id;
    v_left := v_left - v_take;
  end loop;
end;
$$;

-- Devolución: descuenta custodia y recarga la bodega original.
create or replace function public.return_vendor_stock_to_origin(
  p_vendor_id uuid,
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
  v_fallback uuid;
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'invalid_quantity';
  end if;

  update public.vendor_stock
  set quantity = quantity - p_quantity
  where vendor_id = p_vendor_id
    and product_id = p_product_id
    and (
      (variant_id is null and p_variant_id is null)
      or variant_id = p_variant_id
    )
    and quantity >= p_quantity;

  if not found then
    raise exception 'insufficient_vendor_stock';
  end if;

  for r in
    select id, warehouse_id, quantity
    from public.vendor_stock_origins
    where vendor_id = p_vendor_id
      and product_id = p_product_id
      and variant_id is not distinct from p_variant_id
      and quantity > 0
    order by created_at, id
    for update
  loop
    exit when v_left <= 0;
    v_take := least(r.quantity, v_left);
    update public.vendor_stock_origins
    set quantity = quantity - v_take, updated_at = now()
    where id = r.id;
    perform public.load_stock_into_warehouse(r.warehouse_id, p_product_id, p_variant_id, v_take);
    v_left := v_left - v_take;
  end loop;

  if v_left > 0 then
    v_fallback := public.default_physical_warehouse_id();
    if v_fallback is null then
      raise exception 'no_physical_warehouse';
    end if;
    perform public.load_stock_into_warehouse(v_fallback, p_product_id, p_variant_id, v_left);
  end if;
end;
$$;

create or replace function public.take_physical_warehouse_stock(
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_left integer := p_quantity;
  v_take integer;
  v_first uuid;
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
    if v_first is null then
      v_first := r.warehouse_id;
    end if;
    v_left := v_left - v_take;
  end loop;

  if v_left > 0 then
    raise exception 'insufficient_stock';
  end if;

  return v_first;
end;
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
begin
  perform public.take_physical_warehouse_stock(p_product_id, p_variant_id, p_quantity);
end;
$$;

drop function if exists public.assign_vendor_stock(uuid, uuid, uuid, integer, text);

create or replace function public.assign_vendor_stock(
  p_vendor_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer,
  p_notes text default null,
  p_warehouse_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unit_cost numeric(12, 2);
  v_product_name text;
  v_line_total numeric(12, 2);
  v_credit_limit numeric(12, 2);
  v_balance numeric(12, 2);
  v_assignment_id uuid := gen_random_uuid();
  v_is_vendor boolean;
  v_warehouse_id uuid := p_warehouse_id;
  v_size text := '';
  v_color text := '';
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'invalid_quantity';
  end if;

  if v_warehouse_id is null then
    v_warehouse_id := public.default_physical_warehouse_id();
  end if;
  if v_warehouse_id is null then
    raise exception 'warehouse_required';
  end if;

  select is_vendor into v_is_vendor
  from public.profiles
  where id = p_vendor_id;

  if not coalesce(v_is_vendor, false) then
    raise exception 'not_a_vendor';
  end if;

  select p.name, public.round_cop_up(coalesce(p.vendor_price, p.price))
  into v_product_name, v_unit_cost
  from public.products p
  where p.id = p_product_id and p.is_active = true;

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

  v_line_total := public.round_cop_up(v_unit_cost * p_quantity);

  perform public.ensure_vendor_account(p_vendor_id);

  select balance_owed, credit_limit
  into v_balance, v_credit_limit
  from public.vendor_accounts
  where vendor_id = p_vendor_id
  for update;

  if v_credit_limit is not null and (v_balance + v_line_total) > v_credit_limit then
    raise exception 'credit_limit_exceeded';
  end if;

  perform public.release_stock_from_warehouse(v_warehouse_id, p_product_id, p_variant_id, p_quantity);
  perform public.restore_vendor_stock(p_vendor_id, p_product_id, p_variant_id, p_quantity);
  perform public.credit_vendor_origin(p_vendor_id, p_product_id, p_variant_id, v_warehouse_id, p_quantity);

  perform public.add_vendor_ledger_entry(
    p_vendor_id,
    'asignacion',
    v_line_total,
    v_assignment_id,
    coalesce(nullif(trim(p_notes), ''), 'Asignación de inventario: ' || v_product_name || ' × ' || p_quantity)
  );

  insert into public.inventory_movements (
    product_id, variant_id, quantity,
    from_location, to_location, to_vendor_id,
    product_name, size_label, color_label, notes, created_by,
    movement_kind, from_warehouse_id
  ) values (
    p_product_id, p_variant_id, p_quantity,
    'store', 'vendor', p_vendor_id,
    v_product_name, v_size, v_color, nullif(trim(p_notes), ''), auth.uid(),
    'entrega_vendedor', v_warehouse_id
  );

  return v_assignment_id;
end;
$$;

drop function if exists public.transfer_inventory(
  uuid, uuid, integer, public.inventory_location, uuid,
  public.inventory_location, uuid, text, uuid, uuid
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
  end if;

  if p_to_location = 'vendor' then
    select coalesce(is_vendor, false) into v_is_vendor_to
    from public.profiles where id = p_to_vendor_id;
    if not v_is_vendor_to then
      raise exception 'not_a_vendor';
    end if;
  end if;

  -- Devolución vendedor → bodega original (ignora destino elegido: vuelve al origen).
  if p_from_location = 'vendor' and p_to_location = 'store' then
    perform public.return_vendor_stock_to_origin(
      p_from_vendor_id, p_product_id, p_variant_id, p_quantity
    );
    v_to_warehouse := null;
  elsif p_from_location = 'vendor' then
    perform public.decrement_vendor_stock(p_from_vendor_id, p_product_id, p_variant_id, p_quantity);
    perform public.consume_vendor_origins(p_from_vendor_id, p_product_id, p_variant_id, p_quantity);
  else
    perform public.release_stock_from_warehouse(v_from_warehouse, p_product_id, p_variant_id, p_quantity);
  end if;

  if p_from_location = 'vendor' and p_to_location = 'store' then
    null;
  elsif p_to_location = 'vendor' then
    perform public.restore_vendor_stock(p_to_vendor_id, p_product_id, p_variant_id, p_quantity);
    perform public.credit_vendor_origin(
      p_to_vendor_id, p_product_id, p_variant_id, v_from_warehouse, p_quantity
    );
  else
    perform public.load_stock_into_warehouse(v_to_warehouse, p_product_id, p_variant_id, p_quantity);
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
    nullif(trim(p_notes), ''), auth.uid(),
    case
      when p_from_location = 'vendor' then 'devolucion_vendedor'
      when p_to_location = 'vendor' then 'entrega_vendedor'
      else 'traslado'
    end,
    v_from_warehouse, v_to_warehouse
  );

  return v_movement_id;
end;
$$;

create or replace function public.create_retail_sale(
  p_sale_id uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_payment_mode public.retail_payment_mode,
  p_notes text,
  p_items jsonb
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  v_product_id uuid;
  v_variant_id uuid;
  v_qty integer;
  v_unit_price numeric(12, 2);
  v_product_name text;
  v_subtotal numeric(12, 2) := 0;
  v_line_total numeric(12, 2);
  v_customer_id uuid := p_customer_id;
  v_status public.retail_sale_status := 'activa';
  v_amount_paid numeric(12, 2) := 0;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'empty_sale'; end if;

  if v_customer_id is null and coalesce(trim(p_customer_name), '') = '' then
    raise exception 'customer_required';
  end if;

  if v_customer_id is null then
    v_customer_id := public.upsert_store_customer(null, p_customer_name, p_customer_phone, null, null);
  end if;

  insert into public.retail_sales (
    id, sold_by, customer_id, customer_name, customer_phone, payment_mode, status,
    subtotal, total, amount_paid, notes, inventory_applied
  ) values (
    p_sale_id, auth.uid(), v_customer_id,
    nullif(trim(p_customer_name), ''), nullif(trim(p_customer_phone), ''),
    p_payment_mode, 'activa', 0, 0, 0, nullif(trim(p_notes), ''), false
  );

  for item in select * from jsonb_array_elements(p_items) loop
    v_product_id := (item->>'product_id')::uuid;
    v_variant_id := nullif(item->>'variant_id', '')::uuid;
    v_qty := (item->>'quantity')::integer;
    v_unit_price := public.round_cop_up((item->>'unit_price')::numeric);

    select p.name into v_product_name from public.products p where p.id = v_product_id and p.is_active = true;
    if not found then raise exception 'product_not_found'; end if;

    v_line_total := public.round_cop_up(v_unit_price * v_qty);
    v_subtotal := v_subtotal + v_line_total;

    insert into public.retail_sale_items (
      retail_sale_id, product_id, variant_id, size_label, color_label,
      product_name, unit_price, quantity, line_total
    ) values (
      p_sale_id, v_product_id, v_variant_id,
      nullif(item->>'size_label', ''), nullif(item->>'color_label', ''),
      coalesce(nullif(item->>'product_name', ''), v_product_name),
      v_unit_price, v_qty, v_line_total
    );

    perform public.decrement_physical_warehouse_stock(v_product_id, v_variant_id, v_qty);
  end loop;

  v_subtotal := public.round_cop_up(v_subtotal);

  if p_payment_mode = 'contado' then
    v_amount_paid := v_subtotal;
    v_status := 'pagada';
    perform public.add_customer_ledger_entry(
      v_customer_id, 'venta_contado', 0, p_sale_id,
      'Venta de contado — ' || coalesce(nullif(trim(p_customer_name), ''), 'Cliente')
    );
  else
    perform public.add_customer_ledger_entry(
      v_customer_id, 'credito', v_subtotal, p_sale_id,
      'Crédito por venta física — ' || coalesce(nullif(trim(p_customer_name), ''), 'Cliente')
    );
  end if;

  update public.retail_sales
  set subtotal = v_subtotal, total = v_subtotal, amount_paid = v_amount_paid,
      status = v_status, inventory_applied = true,
      customer_id = v_customer_id
  where id = p_sale_id;

  return p_sale_id;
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
  v_source_warehouse uuid;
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
      v_source_warehouse := public.take_physical_warehouse_stock(v_product_id, v_variant_id, v_qty);
      insert into public.vendor_physical_deliveries (
        vendor_id, vendor_sale_id, vendor_sale_item_id,
        product_id, variant_id, quantity, unit_cost, notes, source_warehouse_id
      ) values (
        v_vendor_id, p_sale_id, v_item_id,
        v_product_id, v_variant_id, v_qty, v_vendor_price,
        coalesce(
          nullif(trim(p_notes), ''),
          'Entrega pendiente por venta apartada'
        ),
        v_source_warehouse
      );
    else
      perform public.decrement_vendor_stock(v_vendor_id, v_product_id, v_variant_id, v_qty);
      perform public.consume_vendor_origins(v_vendor_id, v_product_id, v_variant_id, v_qty);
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
  v_warehouse uuid;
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
        for d in
          select id, status, source_warehouse_id
          from public.vendor_physical_deliveries
          where vendor_sale_item_id = r.id
            and status <> 'cancelado'
        loop
          v_warehouse := d.source_warehouse_id;
          if d.status = 'entregado' then
            perform public.return_vendor_stock_to_origin(
              v_vendor_id, r.product_id, r.variant_id, r.quantity
            );
          else
            if v_warehouse is null then
              perform public.restore_physical_warehouse_stock(r.product_id, r.variant_id, r.quantity);
            else
              perform public.load_stock_into_warehouse(v_warehouse, r.product_id, r.variant_id, r.quantity);
            end if;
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
  v_warehouse uuid;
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
  v_warehouse := d.source_warehouse_id;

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

  if v_warehouse is not null then
    perform public.credit_vendor_origin(
      d.vendor_id, d.product_id, d.variant_id, v_warehouse, d.quantity
    );
  end if;

  update public.vendor_physical_deliveries
  set status = 'entregado',
      delivered_by = auth.uid(),
      delivered_at = now(),
      notes = coalesce(nullif(trim(p_notes), ''), notes)
  where id = p_delivery_id;
end;
$$;

create or replace function public.get_vendor_stock_for_staff(p_vendor_id uuid default null)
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
        vs.id,
        vs.vendor_id,
        vs.product_id,
        vs.variant_id,
        vs.quantity,
        vs.unit_cost,
        p.name as product_name,
        p.slug as product_slug,
        coalesce(pv.size_label, '') as size_label,
        coalesce(pv.color_label, '') as color_label,
        (
          select pi.url
          from public.product_images pi
          where pi.product_id = p.id
          order by pi.is_primary desc, pi.sort_order
          limit 1
        ) as image_url,
        (
          select string_agg(w.name || ' (' || o.quantity || ')', ', ' order by w.name)
          from public.vendor_stock_origins o
          join public.warehouses w on w.id = o.warehouse_id
          where o.vendor_id = vs.vendor_id
            and o.product_id = vs.product_id
            and o.variant_id is not distinct from vs.variant_id
            and o.quantity > 0
        ) as origin_warehouses
      from public.vendor_stock vs
      join public.products p on p.id = vs.product_id
      left join public.product_variants pv on pv.id = vs.variant_id
      where vs.vendor_id = v_vendor_id
        and vs.quantity > 0
    ) row
  ), '[]'::json);
end;
$$;

grant execute on function public.release_stock_from_warehouse(uuid, uuid, uuid, integer) to authenticated;
grant execute on function public.load_stock_into_warehouse(uuid, uuid, uuid, integer) to authenticated;
grant execute on function public.default_physical_warehouse_id() to authenticated;
grant execute on function public.credit_vendor_origin(uuid, uuid, uuid, uuid, integer) to authenticated;
grant execute on function public.consume_vendor_origins(uuid, uuid, uuid, integer) to authenticated;
grant execute on function public.return_vendor_stock_to_origin(uuid, uuid, uuid, integer) to authenticated;
grant execute on function public.take_physical_warehouse_stock(uuid, uuid, integer) to authenticated;
grant execute on function public.decrement_physical_warehouse_stock(uuid, uuid, integer) to authenticated;
grant execute on function public.assign_vendor_stock(uuid, uuid, uuid, integer, text, uuid) to authenticated;
grant execute on function public.transfer_inventory(
  uuid, uuid, integer, public.inventory_location, uuid,
  public.inventory_location, uuid, text, uuid, uuid
) to authenticated;
grant execute on function public.create_retail_sale(uuid, uuid, text, text, public.retail_payment_mode, text, jsonb) to authenticated;
grant execute on function public.create_vendor_sale_apartado(uuid, text, text, text, jsonb) to authenticated;
grant execute on function public.cancel_vendor_sale(uuid) to authenticated;
grant execute on function public.deliver_vendor_physical_stock(uuid, text) to authenticated;
grant execute on function public.get_vendor_stock_for_staff(uuid) to authenticated;
