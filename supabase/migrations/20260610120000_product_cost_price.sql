-- Precio de compra (costo interno) además de precio público y mayorista vendedor
alter table public.products
  add column if not exists cost_price numeric(12, 2)
  check (cost_price is null or cost_price >= 0);

comment on column public.products.cost_price is 'Costo de compra / adquisición (solo admin).';
comment on column public.products.price is 'Precio de venta al público en tienda online.';
comment on column public.products.vendor_price is 'Precio mayorista: entrega al vendedor y deuda en cartera.';
