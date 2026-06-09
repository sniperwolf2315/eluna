-- Precio de oferta (10 % sobre precio público)
-- npx supabase db query -f supabase/migrations/20260616120000_product_sale_price.sql --linked

alter table public.products
  add column if not exists sale_price numeric(12, 2)
  check (sale_price is null or sale_price >= 0);
