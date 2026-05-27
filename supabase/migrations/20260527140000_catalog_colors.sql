-- Colores del catálogo (flor + filtro)
create table if not exists public.catalog_colors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  hex text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.catalog_colors enable row level security;

drop policy if exists "catalog_colors_public_read" on public.catalog_colors;
create policy "catalog_colors_public_read"
  on public.catalog_colors for select
  using (is_active = true);

drop policy if exists "catalog_colors_admin_all" on public.catalog_colors;
create policy "catalog_colors_admin_all"
  on public.catalog_colors for all
  using (public.is_admin())
  with check (public.is_admin());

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
