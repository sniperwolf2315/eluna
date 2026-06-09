-- Categorías con jerarquía (principal → subcategorías)

alter table public.categories
  add column if not exists parent_id uuid references public.categories (id) on delete set null,
  add column if not exists sort_order integer not null default 0;

create index if not exists categories_parent_id_idx on public.categories (parent_id);

comment on column public.categories.parent_id is 'Null = categoría principal; con valor = subcategoría';
comment on column public.categories.sort_order is 'Orden de visualización (menor primero)';
