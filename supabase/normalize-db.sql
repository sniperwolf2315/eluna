-- =============================================================================
-- ELUNA — Normalizar base existente (idempotente, seguro de reejecutar)
-- =============================================================================
-- Usa este archivo si tu proyecto ya existía y no quieres reset.sql.
-- Si acabas de ejecutar reset.sql + schema.sql y todo funciona, NO es obligatorio.
--
-- Corrige: columnas faltantes, RLS de checkout (pedidos invitados), RPC de pedidos.
-- No borra datos. No toca profiles ni el bucket (solo políticas Storage).
-- =============================================================================

-- --- Enums ---
do $$ begin
  create type public.order_status as enum (
    'pendiente', 'pagado', 'enviado', 'entregado', 'cancelado'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.size_scheme as enum ('none', 'nino', 'adulto');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.dispatch_mode as enum ('store', 'supplier');
exception when duplicate_object then null;
end $$;

-- --- Tabla proveedores ---
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null,
  phone text,
  email text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_suppliers_active on public.suppliers(is_active);

-- --- Columnas en products ---
alter table public.products
  add column if not exists size_scheme public.size_scheme not null default 'none',
  add column if not exists dispatch_mode public.dispatch_mode not null default 'store',
  add column if not exists origin_city text,
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null;

create index if not exists idx_products_supplier on public.products(supplier_id);

-- --- Variantes por talla ---
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  size_label text not null,
  stock integer not null default 0 check (stock >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (product_id, size_label)
);

create index if not exists idx_product_variants_product on public.product_variants(product_id);

alter table public.product_variants enable row level security;

-- --- Pedidos: envío ---
alter table public.orders
  add column if not exists shipping_cost numeric(12, 2) not null default 0,
  add column if not exists shipping_carrier text default 'inter_rapidisimo',
  add column if not exists shipping_department text,
  add column if not exists shipping_municipality text;

update public.orders
set
  shipping_municipality = coalesce(shipping_municipality, shipping_city),
  shipping_department = coalesce(
    shipping_department,
    case
      when shipping_city in (
        'Bogotá', 'Soacha', 'Chía', 'Cajicá', 'Zipaquirá', 'Mosquera', 'Funza',
        'Madrid', 'Facatativá', 'Fusagasugá', 'Girardot', 'La Mesa', 'Silvania', 'Pacho'
      ) then 'Cundinamarca'
      when shipping_city in ('Medellín', 'Bello', 'Envigado', 'Itagüí') then 'Antioquia'
      when shipping_city in ('Cali', 'Palmira', 'Yumbo') then 'Valle del Cauca'
      else 'Cundinamarca'
    end
  )
where shipping_municipality is null or shipping_department is null;

update public.orders
set shipping_city = shipping_municipality
where shipping_municipality is not null
  and shipping_city is distinct from shipping_municipality;

do $$ begin
  alter table public.orders alter column shipping_department set not null;
  alter table public.orders alter column shipping_municipality set not null;
exception when others then null;
end $$;

-- --- Detalle pedido: tallas ---
alter table public.order_items
  add column if not exists size_label text,
  add column if not exists variant_id uuid references public.product_variants(id) on delete set null;

-- --- Stock sincronizado con variantes ---
create or replace function public.sync_product_stock_from_variants()
returns trigger as $$
begin
  update public.products p
  set stock = coalesce((
    select sum(v.stock)::integer from public.product_variants v
    where v.product_id = coalesce(new.product_id, old.product_id)
  ), 0)
  where p.id = coalesce(new.product_id, old.product_id)
    and p.size_scheme != 'none';
  return coalesce(new, old);
end;
$$ language plpgsql;

drop trigger if exists sync_stock_on_variant on public.product_variants;
create trigger sync_stock_on_variant
  after insert or update or delete on public.product_variants
  for each row execute function public.sync_product_stock_from_variants();

update public.products
set origin_city = 'Facatativá'
where dispatch_mode = 'store' and (origin_city is null or origin_city = '');

-- --- RLS proveedores y variantes ---
drop policy if exists "product_variants_public_read" on public.product_variants;
create policy "product_variants_public_read"
  on public.product_variants for select
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.is_active = true
    )
  );

drop policy if exists "product_variants_admin_all" on public.product_variants;
create policy "product_variants_admin_all"
  on public.product_variants for all
  using (public.is_admin())
  with check (public.is_admin());

alter table public.suppliers enable row level security;

drop policy if exists "suppliers_admin_all" on public.suppliers;
create policy "suppliers_admin_all"
  on public.suppliers for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "suppliers_public_read_active" on public.suppliers;
create policy "suppliers_public_read_active"
  on public.suppliers for select
  using (is_active = true);

-- --- Checkout: permitir crear pedido sin login (CRÍTICO) ---
drop policy if exists "orders_insert_authenticated" on public.orders;
drop policy if exists "orders_insert_guest" on public.orders;
create policy "orders_insert_guest"
  on public.orders
  as permissive
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "order_items_insert_with_order" on public.order_items;
create policy "order_items_insert_with_order"
  on public.order_items
  as permissive
  for insert
  to anon, authenticated
  with check (true);

grant insert on public.orders to anon, authenticated;
grant insert on public.order_items to anon, authenticated;

-- --- RPC consulta pedido (invitado con email) ---
drop function if exists public.get_order_for_customer(uuid, text);

create function public.get_order_for_customer(p_order_id uuid, p_email text)
returns table (
  id uuid,
  user_id uuid,
  status public.order_status,
  customer_name text,
  customer_email text,
  customer_phone text,
  shipping_address text,
  shipping_department text,
  shipping_municipality text,
  shipping_city text,
  shipping_notes text,
  subtotal numeric,
  shipping_cost numeric,
  total numeric,
  payment_reference text,
  payment_provider text,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    o.id, o.user_id, o.status, o.customer_name, o.customer_email,
    o.customer_phone, o.shipping_address, o.shipping_department, o.shipping_municipality,
    o.shipping_city, o.shipping_notes, o.subtotal, o.shipping_cost, o.total,
    o.payment_reference, o.payment_provider, o.created_at, o.updated_at
  from public.orders o
  where o.id = p_order_id
    and lower(trim(o.customer_email)) = lower(trim(p_email));
$$;

grant execute on function public.get_order_for_customer(uuid, text) to anon, authenticated;

drop function if exists public.get_order_items_for_customer(uuid, text);

create function public.get_order_items_for_customer(p_order_id uuid, p_email text)
returns setof public.order_items
language sql
security definer
set search_path = public
as $$
  select oi.*
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.id = p_order_id
    and lower(trim(o.customer_email)) = lower(trim(p_email));
$$;

grant execute on function public.get_order_items_for_customer(uuid, text) to anon, authenticated;

-- --- Storage (bucket debe existir en Dashboard: product-images) ---
drop policy if exists "product_images_public_read" on storage.objects;
drop policy if exists "product_images_admin_upload" on storage.objects;
drop policy if exists "product_images_admin_update" on storage.objects;
drop policy if exists "product_images_admin_delete" on storage.objects;

create policy "product_images_public_read"
  on storage.objects for select
  using (bucket_id = 'product-images');

create policy "product_images_admin_upload"
  on storage.objects for insert
  with check (bucket_id = 'product-images' and public.is_admin());

create policy "product_images_admin_update"
  on storage.objects for update
  using (bucket_id = 'product-images' and public.is_admin());

create policy "product_images_admin_delete"
  on storage.objects for delete
  using (bucket_id = 'product-images' and public.is_admin());
