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
-- Producción nueva: solo schema.sql + storage.sql + make-admin. NO uses reset.sql.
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
  created_at timestamptz not null default now()
);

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
  dispatch_mode public.dispatch_mode not null default 'store',
  origin_city text,
  supplier_id uuid references public.suppliers(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Variantes por talla
create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  size_label text not null,
  stock integer not null default 0 check (stock >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (product_id, size_label)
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
  product_name text not null,
  unit_price numeric(12, 2) not null,
  quantity integer not null check (quantity > 0),
  line_total numeric(12, 2) not null
);

-- Índices
create index if not exists idx_products_category on public.products(category_id);
create index if not exists idx_products_active on public.products(is_active);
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
drop policy if exists "categories_public_read" on public.categories;
drop policy if exists "products_public_read" on public.products;
drop policy if exists "product_images_public_read" on public.product_images;
drop policy if exists "product_variants_public_read" on public.product_variants;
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
drop policy if exists "orders_admin_update" on public.orders;
drop policy if exists "order_items_insert_with_order" on public.order_items;
drop policy if exists "order_items_select" on public.order_items;

-- Lectura pública: catálogo activo
create policy "categories_public_read"
  on public.categories for select
  using (true);

create policy "products_public_read"
  on public.products for select
  using (is_active = true);

create policy "product_images_public_read"
  on public.product_images for select
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.is_active = true
    )
  );

create policy "product_variants_public_read"
  on public.product_variants for select
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.is_active = true
    )
  );

-- Perfiles: propio usuario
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

-- Origen por defecto en productos despachados por la tienda
update public.products
set origin_city = 'Facatativá'
where dispatch_mode = 'store' and (origin_city is null or origin_city = '');

-- Storage: ver storage.sql (bucket product-images en Dashboard)
-- Datos demo: ver seed.sql
