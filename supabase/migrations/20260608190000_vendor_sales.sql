-- Ventas físicas con vendedores: rol vendedor, apartados y precio especial
-- Aplicar en DEV y PROD:
--   npx supabase link --project-ref TU_REF
--   npx supabase db query -f supabase/migrations/20260608190000_vendor_sales.sql --linked

-- Rol vendedor en perfiles
alter table public.profiles
  add column if not exists is_vendor boolean not null default false;

-- Precio especial para vendedores (base de entrega); price = precio tienda online
alter table public.products
  add column if not exists vendor_price numeric(12, 2)
  check (vendor_price is null or vendor_price >= 0);

-- Estado de venta física
do $$ begin
  create type public.vendor_sale_status as enum ('apartado', 'confirmado', 'cancelado');
exception when duplicate_object then null;
end $$;

create table if not exists public.vendor_sales (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references auth.users(id) on delete restrict,
  status public.vendor_sale_status not null default 'apartado',
  customer_name text,
  customer_phone text,
  notes text,
  subtotal numeric(12, 2) not null default 0 check (subtotal >= 0),
  total numeric(12, 2) not null default 0 check (total >= 0),
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz,
  inventory_applied boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.vendor_sale_items (
  id uuid primary key default gen_random_uuid(),
  vendor_sale_id uuid not null references public.vendor_sales(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  size_label text,
  color_label text,
  product_name text not null,
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  retail_price numeric(12, 2) not null check (retail_price >= 0),
  quantity integer not null check (quantity > 0),
  line_total numeric(12, 2) not null check (line_total >= 0)
);

create index if not exists idx_vendor_sales_vendor on public.vendor_sales(vendor_id);
create index if not exists idx_vendor_sales_status on public.vendor_sales(status);
create index if not exists idx_vendor_sale_items_sale on public.vendor_sale_items(vendor_sale_id);

drop trigger if exists vendor_sales_updated_at on public.vendor_sales;
create trigger vendor_sales_updated_at
  before update on public.vendor_sales
  for each row execute function public.set_updated_at();

-- Helpers de rol
create or replace function public.is_vendor()
returns boolean as $$
  select coalesce(
    (select is_vendor from public.profiles where id = auth.uid()),
    false
  );
$$ language sql security definer stable;

create or replace function public.is_staff()
returns boolean as $$
  select public.is_admin() or public.is_vendor();
$$ language sql security definer stable;

-- RLS
alter table public.vendor_sales enable row level security;
alter table public.vendor_sale_items enable row level security;

drop policy if exists "vendor_sales_admin_select" on public.vendor_sales;
drop policy if exists "vendor_sales_vendor_select_own" on public.vendor_sales;
drop policy if exists "vendor_sale_items_admin_select" on public.vendor_sale_items;
drop policy if exists "vendor_sale_items_vendor_select_own" on public.vendor_sale_items;
drop policy if exists "products_vendor_read" on public.products;
drop policy if exists "product_variants_vendor_read" on public.product_variants;
drop policy if exists "product_images_vendor_read" on public.product_images;
drop policy if exists "categories_vendor_read" on public.categories;
drop policy if exists "catalog_colors_vendor_read" on public.catalog_colors;

create policy "vendor_sales_admin_select"
  on public.vendor_sales for select to authenticated
  using (public.is_admin());

create policy "vendor_sales_vendor_select_own"
  on public.vendor_sales for select to authenticated
  using (public.is_vendor() and vendor_id = auth.uid());

create policy "vendor_sale_items_admin_select"
  on public.vendor_sale_items for select to authenticated
  using (public.is_admin());

create policy "vendor_sale_items_vendor_select_own"
  on public.vendor_sale_items for select to authenticated
  using (
    public.is_vendor()
    and exists (
      select 1 from public.vendor_sales vs
      where vs.id = vendor_sale_id and vs.vendor_id = auth.uid()
    )
  );

create policy "products_vendor_read"
  on public.products for select to authenticated
  using (public.is_vendor() and is_active = true);

create policy "product_variants_vendor_read"
  on public.product_variants for select to authenticated
  using (
    public.is_vendor()
    and exists (
      select 1 from public.products p
      where p.id = product_id and p.is_active = true
    )
  );

create policy "product_images_vendor_read"
  on public.product_images for select to authenticated
  using (
    public.is_vendor()
    and exists (
      select 1 from public.products p
      where p.id = product_id and p.is_active = true
    )
  );

create policy "categories_vendor_read"
  on public.categories for select to authenticated
  using (public.is_vendor());

create policy "catalog_colors_vendor_read"
  on public.catalog_colors for select to authenticated
  using (public.is_vendor());

-- Crear apartado: descuenta inventario online de inmediato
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
    p_sale_id, auth.uid(), 'apartado',
    nullif(trim(p_customer_name), ''),
    nullif(trim(p_customer_phone), ''),
    nullif(trim(p_notes), ''),
    0, 0, false
  );

  for item in select * from jsonb_array_elements(p_items) loop
    v_product_id := (item->>'product_id')::uuid;
    v_variant_id := nullif(item->>'variant_id', '')::uuid;
    v_qty := (item->>'quantity')::integer;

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
      product_name, unit_price, retail_price, quantity, line_total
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
      v_line_total
    );

    perform public.decrement_stock_for_line(v_product_id, v_variant_id, v_qty);
  end loop;

  update public.vendor_sales
  set subtotal = v_subtotal, total = v_subtotal, inventory_applied = true
  where id = p_sale_id;

  return p_sale_id;
end;
$$;

-- Confirmar venta (solo admin)
create or replace function public.confirm_vendor_sale(p_sale_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status public.vendor_sale_status;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select status into v_status
  from public.vendor_sales
  where id = p_sale_id
  for update;

  if not found then
    raise exception 'sale_not_found';
  end if;

  if v_status <> 'apartado' then
    raise exception 'invalid_status';
  end if;

  update public.vendor_sales
  set status = 'confirmado',
      confirmed_by = auth.uid(),
      confirmed_at = now()
  where id = p_sale_id;
end;
$$;

-- Cancelar apartado: restaura inventario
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
      select product_id, variant_id, quantity
      from public.vendor_sale_items
      where vendor_sale_id = p_sale_id
    loop
      perform public.restore_stock_for_line(r.product_id, r.variant_id, r.quantity);
    end loop;
  end if;

  update public.vendor_sales
  set status = 'cancelado', inventory_applied = false
  where id = p_sale_id;
end;
$$;

-- Listar ventas físicas (admin: todas; vendedor: propias)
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
              'line_total', vsi.line_total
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

grant execute on function public.create_vendor_sale_apartado(
  uuid, text, text, text, jsonb
) to authenticated;

grant execute on function public.confirm_vendor_sale(uuid) to authenticated;
grant execute on function public.cancel_vendor_sale(uuid) to authenticated;
grant execute on function public.get_vendor_sales_for_staff() to authenticated;
