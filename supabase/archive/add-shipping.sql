-- Ejecutar en Supabase SQL Editor (proyecto ya creado)

alter table public.orders
  add column if not exists shipping_cost numeric(12, 2) not null default 0,
  add column if not exists shipping_carrier text default 'inter_rapidisimo';

comment on column public.orders.shipping_cost is 'Costo de envío en COP';
comment on column public.orders.shipping_carrier is 'Transportadora: inter_rapidisimo, otro, recogida';
