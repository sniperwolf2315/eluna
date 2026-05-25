-- Eluna — Esquema inicial
-- Ejecutar en Supabase → SQL Editor (todo el archivo)

-- Extensiones
create extension if not exists "uuid-ossp";

-- Enums
create type public.order_status as enum (
  'pendiente',
  'pagado',
  'enviado',
  'entregado',
  'cancelado'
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
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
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

-- Perfiles (extiende auth.users)
create table public.profiles (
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
  product_name text not null,
  unit_price numeric(12, 2) not null,
  quantity integer not null check (quantity > 0),
  line_total numeric(12, 2) not null
);

-- Índices
create index idx_products_category on public.products(category_id);
create index idx_products_active on public.products(is_active);
create index idx_orders_status on public.orders(status);
create index idx_orders_user on public.orders(user_id);
create index idx_product_images_product on public.product_images(product_id);

-- updated_at automático
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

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

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- RLS
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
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

-- Pedidos: cliente crea y ve los suyos; admin todo
create policy "orders_insert_authenticated"
  on public.orders for insert
  with check (auth.uid() is not null or true);

create policy "orders_select_own"
  on public.orders for select
  using (user_id = auth.uid() or public.is_admin());

create policy "orders_admin_update"
  on public.orders for update
  using (public.is_admin());

create policy "order_items_insert_with_order"
  on public.order_items for insert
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
create or replace function public.get_order_for_customer(p_order_id uuid, p_email text)
returns table (
  id uuid,
  user_id uuid,
  status public.order_status,
  customer_name text,
  customer_email text,
  customer_phone text,
  shipping_address text,
  shipping_city text,
  shipping_notes text,
  subtotal numeric,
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
    o.customer_phone, o.shipping_address, o.shipping_city, o.shipping_notes,
    o.subtotal, o.total, o.payment_reference, o.payment_provider,
    o.created_at, o.updated_at
  from public.orders o
  where o.id = p_order_id
    and lower(trim(o.customer_email)) = lower(trim(p_email));
$$;

grant execute on function public.get_order_for_customer(uuid, text) to anon, authenticated;

create or replace function public.get_order_items_for_customer(p_order_id uuid, p_email text)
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

-- Storage bucket (crear en dashboard: product-images, público lectura)
-- insert into storage.buckets (id, name, public) values ('product-images', 'product-images', true);

-- Datos de ejemplo (opcional)
insert into public.categories (name, slug, description) values
  ('General', 'general', 'Productos destacados'),
  ('Novedades', 'novedades', 'Lo más reciente');

insert into public.products (category_id, name, slug, description, price, stock, is_active)
select c.id, 'Producto demo', 'producto-demo',
  'Descripción de ejemplo para tu primera publicación en Eluna.',
  49900, 10, true
from public.categories c where c.slug = 'general' limit 1;
