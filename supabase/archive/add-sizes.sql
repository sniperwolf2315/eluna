-- Ejecutar en Supabase SQL Editor (proyecto Eluna existente)

create type public.size_scheme as enum ('none', 'nino', 'adulto');

alter table public.products
  add column if not exists size_scheme public.size_scheme not null default 'none';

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

alter table public.order_items
  add column if not exists size_label text,
  add column if not exists variant_id uuid references public.product_variants(id) on delete set null;

alter table public.product_variants enable row level security;

create policy "product_variants_public_read"
  on public.product_variants for select
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.is_active = true
    )
  );

create policy "product_variants_admin_all"
  on public.product_variants for all
  using (public.is_admin())
  with check (public.is_admin());

-- Sincronizar stock total del producto cuando usa tallas
create or replace function public.sync_product_stock_from_variants()
returns trigger as $$
begin
  update public.products p
  set stock = coalesce((
    select sum(v.stock)::integer
    from public.product_variants v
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
