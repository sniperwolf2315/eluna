-- Proveedores y vínculo en productos (ejecutar en Supabase SQL Editor)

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

alter table public.products
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null;

create index if not exists idx_products_supplier on public.products(supplier_id);

alter table public.suppliers enable row level security;

create policy "suppliers_admin_all"
  on public.suppliers for all
  using (public.is_admin())
  with check (public.is_admin());

create policy "suppliers_public_read_active"
  on public.suppliers for select
  using (is_active = true);
