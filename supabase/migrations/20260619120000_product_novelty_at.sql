-- Fecha de novedad: creación o última edición relevante en admin (ventana de 10 días en tienda)
-- npx supabase db query -f supabase/migrations/20260619120000_product_novelty_at.sql --linked

alter table public.products
  add column if not exists novelty_at timestamptz;

update public.products
set novelty_at = created_at
where novelty_at is null;

alter table public.products
  alter column novelty_at set default now(),
  alter column novelty_at set not null;

comment on column public.products.novelty_at is
  'Inicio de ventana en sección Novedades; se actualiza al crear o editar desde admin.';
