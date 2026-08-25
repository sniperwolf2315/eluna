-- =============================================================================
-- ELUNA — Esquema completo (única fuente de verdad)
-- =============================================================================
-- Proyecto NUEVO:
--   schema.sql → bucket product-images → storage.sql → make-admin.sql
--
-- Reorganizar tablas (conserva admin y bucket):
--   reset.sql → schema.sql → (opcional seed.sql)
--   No ejecutes storage.sql ni make-admin.sql otra vez si ya estaban bien.
--
-- Producción nueva: schema.sql + storage.sql + make-admin (inventario y admin pedidos incluidos).
-- NO uses reset.sql en prod con datos reales.
-- Migraciones futuras: supabase/migrations/YYYYMMDD_descripcion.sql
-- =============================================================================

-- Extensiones
create extension if not exists "uuid-ossp";

-- Enums (idempotente)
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

-- Proveedores
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null,
  phone text,
  email text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Categorías
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  parent_id uuid references public.categories (id) on delete set null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- Colores del catálogo (filtro y selector con flor)
create table public.catalog_colors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  hex text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.catalog_colors (name, slug, hex, sort_order) values
  ('Rojo', 'rojo', '#E53935', 1),
  ('Negro', 'negro', '#1C1C1C', 2),
  ('Azul', 'azul', '#1E88E5', 3),
  ('Vinotinto', 'vinotinto', '#6B2D3C', 4),
  ('Rosa', 'rosa', '#EC407A', 5),
  ('Blanco', 'blanco', '#F5F5F5', 6)
on conflict (slug) do update set
  name = excluded.name,
  hex = excluded.hex,
  sort_order = excluded.sort_order,
  is_active = true;

-- Productos
create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  description text,
  price numeric(12, 2) not null check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  size_scheme public.size_scheme not null default 'none',
  use_colors boolean not null default false,
  color_options text[] not null default '{}',
  dispatch_mode public.dispatch_mode not null default 'store',
  origin_city text,
  supplier_id uuid references public.suppliers(id) on delete set null,
  is_active boolean not null default true,
  listed_in_store boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  novelty_at timestamptz not null default now()
);

-- Variantes por talla
create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  size_label text not null default '',
  color_label text not null default '',
  stock integer not null default 0 check (stock >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (product_id, size_label, color_label)
);

-- Imágenes de producto
create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  url text not null,
  alt_text text,
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

-- Perfiles (extiende auth.users; se conserva en reset.sql)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- Pedidos
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  status public.order_status not null default 'pendiente',
  customer_name text not null,
  customer_email text not null,
  customer_phone text,
  shipping_address text not null,
  shipping_department text not null,
  shipping_municipality text not null,
  shipping_city text not null,
  shipping_notes text,
  subtotal numeric(12, 2) not null,
  shipping_cost numeric(12, 2) not null default 0,
  total numeric(12, 2) not null,
  shipping_carrier text default 'inter_rapidisimo',
  payment_reference text,
  payment_provider text,
  inventory_applied boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Detalle de pedido
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  size_label text,
  color_label text,
  product_name text not null,
  unit_price numeric(12, 2) not null,
  quantity integer not null check (quantity > 0),
  line_total numeric(12, 2) not null
);

-- Índices
create index if not exists idx_products_category on public.products(category_id);
create index if not exists idx_products_active on public.products(is_active);
create index if not exists idx_products_listed_in_store on public.products(listed_in_store);
create index if not exists idx_orders_status on public.orders(status);
create index if not exists idx_orders_user on public.orders(user_id);
create index if not exists idx_product_images_product on public.product_images(product_id);
create index if not exists idx_product_variants_product on public.product_variants(product_id);
create index if not exists idx_suppliers_active on public.suppliers(is_active);
create index if not exists idx_products_supplier on public.products(supplier_id);

-- updated_at automático
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists products_updated_at on public.products;
create trigger products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists orders_updated_at on public.orders;
create trigger orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- Perfil al registrarse
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data->>'full_name');
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- RLS
alter table public.categories enable row level security;
alter table public.catalog_colors enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;
alter table public.suppliers enable row level security;
alter table public.profiles enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- Helper: es admin
create or replace function public.is_admin()
returns boolean as $$
  select coalesce(
    (select is_admin from public.profiles where id = auth.uid()),
    false
  );
$$ language sql security definer stable;

-- Políticas RLS (drop + create = reinstalable tras reset.sql)
drop policy if exists "catalog_colors_public_read" on public.catalog_colors;
drop policy if exists "catalog_colors_admin_all" on public.catalog_colors;
drop policy if exists "categories_public_read" on public.categories;
drop policy if exists "products_public_read" on public.products;
drop policy if exists "product_images_public_read" on public.product_images;
drop policy if exists "product_variants_public_read" on public.product_variants;
drop policy if exists "profiles_admin_select" on public.profiles;
drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "categories_admin_all" on public.categories;
drop policy if exists "products_admin_all" on public.products;
drop policy if exists "product_images_admin_all" on public.product_images;
drop policy if exists "product_variants_admin_all" on public.product_variants;
drop policy if exists "suppliers_admin_all" on public.suppliers;
drop policy if exists "suppliers_public_read_active" on public.suppliers;
drop policy if exists "orders_insert_authenticated" on public.orders;
drop policy if exists "orders_insert_guest" on public.orders;
drop policy if exists "orders_select_own" on public.orders;
drop policy if exists "orders_admin_select" on public.orders;
drop policy if exists "orders_admin_update" on public.orders;
drop policy if exists "order_items_insert_with_order" on public.order_items;
drop policy if exists "order_items_select" on public.order_items;
drop policy if exists "order_items_admin_select" on public.order_items;

-- Lectura pública: catálogo activo
create policy "catalog_colors_public_read"
  on public.catalog_colors for select
  using (is_active = true or public.is_admin());

create policy "catalog_colors_admin_all"
  on public.catalog_colors for all
  using (public.is_admin())
  with check (public.is_admin());

create policy "categories_public_read"
  on public.categories for select
  using (true);

create policy "products_public_read"
  on public.products for select
  using (is_active = true and listed_in_store = true);

create policy "product_images_public_read"
  on public.product_images for select
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.is_active = true and p.listed_in_store = true
    )
  );

create policy "product_variants_public_read"
  on public.product_variants for select
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.is_active = true and p.listed_in_store = true
    )
  );

-- Perfiles: propio usuario o cualquier perfil si eres admin
drop policy if exists "profiles_admin_select" on public.profiles;
create policy "profiles_admin_select"
  on public.profiles for select
  to authenticated
  using (public.is_admin());

create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id);

-- Admin: CRUD catálogo
create policy "categories_admin_all"
  on public.categories for all
  using (public.is_admin())
  with check (public.is_admin());

create policy "products_admin_all"
  on public.products for all
  using (public.is_admin())
  with check (public.is_admin());

create policy "product_images_admin_all"
  on public.product_images for all
  using (public.is_admin())
  with check (public.is_admin());

create policy "product_variants_admin_all"
  on public.product_variants for all
  using (public.is_admin())
  with check (public.is_admin());

create policy "suppliers_admin_all"
  on public.suppliers for all
  using (public.is_admin())
  with check (public.is_admin());

create policy "suppliers_public_read_active"
  on public.suppliers for select
  using (is_active = true);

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

-- Pedidos: invitados y usuarios pueden crear (checkout); admin gestiona
create policy "orders_insert_guest"
  on public.orders
  as permissive
  for insert
  to anon, authenticated
  with check (true);

create policy "orders_select_own"
  on public.orders for select
  using (user_id = auth.uid() or public.is_admin());

create policy "orders_admin_update"
  on public.orders for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "order_items_insert_with_order"
  on public.order_items
  as permissive
  for insert
  to anon, authenticated
  with check (true);

create policy "order_items_select"
  on public.order_items for select
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id
        and (o.user_id = auth.uid() or public.is_admin())
    )
  );

-- Consulta segura de pedido (invitados: id + email en URL)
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
    o.payment_reference, o.payment_provider,
    o.created_at, o.updated_at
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

-- -----------------------------------------------------------------------------
-- Inventario: descontar al crear pedido, restaurar al cancelar
-- -----------------------------------------------------------------------------
create or replace function public.decrement_stock_for_line(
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
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'invalid_quantity';
  end if;

  if p_variant_id is not null then
    update public.product_variants
    set stock = stock - p_quantity
    where id = p_variant_id
      and product_id = p_product_id
      and stock >= p_quantity;

    if not found then
      raise exception 'insufficient_stock';
    end if;
    return;
  end if;

  update public.products
  set stock = stock - p_quantity
  where id = p_product_id
    and stock >= p_quantity;

  if not found then
    raise exception 'insufficient_stock';
  end if;
end;
$$;

create or replace function public.restore_stock_for_line(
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
  if p_quantity is null or p_quantity <= 0 then
    return;
  end if;

  if p_variant_id is not null then
    update public.product_variants
    set stock = stock + p_quantity
    where id = p_variant_id
      and product_id = p_product_id;
  else
    update public.products
    set stock = stock + p_quantity
    where id = p_product_id;
  end if;

  update public.products
  set listed_in_store = true
  where id = p_product_id
    and listed_in_store = false;
end;
$$;

create or replace function public.apply_order_inventory(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_applied boolean;
begin
  select inventory_applied into v_applied
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'order_not_found';
  end if;

  if v_applied then
    return;
  end if;

  for r in
    select product_id, variant_id, quantity
    from public.order_items
    where order_id = p_order_id
  loop
    perform public.decrement_stock_for_line(r.product_id, r.variant_id, r.quantity);
  end loop;

  update public.orders
  set inventory_applied = true
  where id = p_order_id;
end;
$$;

create or replace function public.restore_order_inventory(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_applied boolean;
begin
  select inventory_applied into v_applied
  from public.orders
  where id = p_order_id
  for update;

  if not found or not v_applied then
    return;
  end if;

  for r in
    select product_id, variant_id, quantity
    from public.order_items
    where order_id = p_order_id
  loop
    perform public.restore_stock_for_line(r.product_id, r.variant_id, r.quantity);
  end loop;

  update public.orders
  set inventory_applied = false
  where id = p_order_id;
end;
$$;

drop function if exists public.create_order_with_stock(
  uuid, uuid, text, text, text, text, text, text, text, text, numeric, numeric, text, numeric, jsonb
);

create or replace function public.create_order_with_stock(
  p_order_id uuid,
  p_user_id uuid,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_shipping_address text,
  p_shipping_department text,
  p_shipping_municipality text,
  p_shipping_city text,
  p_shipping_notes text,
  p_subtotal numeric,
  p_shipping_cost numeric,
  p_shipping_carrier text,
  p_total numeric,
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
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_order';
  end if;

  insert into public.orders (
    id, user_id, status, customer_name, customer_email, customer_phone,
    shipping_address, shipping_department, shipping_municipality, shipping_city,
    shipping_notes, subtotal, shipping_cost, shipping_carrier, total,
    inventory_applied
  ) values (
    p_order_id, p_user_id, 'pendiente', p_customer_name, p_customer_email, p_customer_phone,
    p_shipping_address, p_shipping_department, p_shipping_municipality, p_shipping_city,
    p_shipping_notes, p_subtotal, p_shipping_cost, p_shipping_carrier, p_total,
    false
  );

  for item in select * from jsonb_array_elements(p_items) loop
    v_product_id := (item->>'product_id')::uuid;
    v_variant_id := nullif(item->>'variant_id', '')::uuid;
    v_qty := (item->>'quantity')::integer;

    insert into public.order_items (
      order_id, product_id, variant_id, size_label, color_label,
      product_name, unit_price, quantity, line_total
    ) values (
      p_order_id,
      v_product_id,
      v_variant_id,
      nullif(item->>'size_label', ''),
      nullif(item->>'color_label', ''),
      item->>'product_name',
      (item->>'unit_price')::numeric,
      v_qty,
      (item->>'line_total')::numeric
    );

    perform public.decrement_stock_for_line(v_product_id, v_variant_id, v_qty);
  end loop;

  update public.orders
  set inventory_applied = true
  where id = p_order_id;

  return p_order_id;
end;
$$;

grant execute on function public.create_order_with_stock(
  uuid, uuid, text, text, text, text, text, text, text, text, numeric, numeric, text, numeric, jsonb
) to anon, authenticated;

grant execute on function public.apply_order_inventory(uuid) to authenticated;
grant execute on function public.restore_order_inventory(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Panel admin: listar pedidos y cambiar estado (restaura stock al cancelar)
-- -----------------------------------------------------------------------------
create policy "orders_admin_select"
  on public.orders
  for select
  to authenticated
  using (public.is_admin());

create policy "order_items_admin_select"
  on public.order_items
  for select
  to authenticated
  using (public.is_admin());

drop function if exists public.get_orders_for_admin();

create function public.get_orders_for_admin()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  result json;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select coalesce(
    json_agg(
      json_build_object(
        'id', o.id,
        'user_id', o.user_id,
        'status', o.status,
        'customer_name', o.customer_name,
        'customer_email', o.customer_email,
        'customer_phone', o.customer_phone,
        'shipping_address', o.shipping_address,
        'shipping_department', o.shipping_department,
        'shipping_municipality', o.shipping_municipality,
        'shipping_city', o.shipping_city,
        'shipping_notes', o.shipping_notes,
        'subtotal', o.subtotal,
        'shipping_cost', o.shipping_cost,
        'total', o.total,
        'shipping_carrier', o.shipping_carrier,
        'payment_reference', o.payment_reference,
        'payment_provider', o.payment_provider,
        'created_at', o.created_at,
        'updated_at', o.updated_at,
        'order_items', coalesce(
          (
            select json_agg(oi order by oi.product_name)
            from public.order_items oi
            where oi.order_id = o.id
          ),
          '[]'::json
        )
      )
      order by o.created_at desc
    ),
    '[]'::json
  )
  into result
  from public.orders o;

  return result;
end;
$$;

grant execute on function public.get_orders_for_admin() to authenticated;

drop function if exists public.update_order_status_admin(uuid, public.order_status);

create or replace function public.update_order_status_admin(
  p_order_id uuid,
  p_status public.order_status
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current public.order_status;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select status into v_current
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'order_not_found';
  end if;

  if p_status = 'cancelado' and v_current is distinct from 'cancelado' then
    perform public.restore_order_inventory(p_order_id);
  end if;

  update public.orders
  set status = p_status
  where id = p_order_id;
end;
$$;

grant execute on function public.update_order_status_admin(uuid, public.order_status) to authenticated;

-- Origen por defecto en productos despachados por la tienda
update public.products
set origin_city = 'Facatativá'
where dispatch_mode = 'store' and (origin_city is null or origin_city = '');

-- Storage: ver storage.sql (bucket product-images en Dashboard)
-- Datos demo: ver seed.sql
