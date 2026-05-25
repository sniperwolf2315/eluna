-- Origen de despacho por producto (ejecutar en Supabase SQL Editor)

create type public.dispatch_mode as enum ('store', 'supplier');

alter table public.products
  add column if not exists dispatch_mode public.dispatch_mode not null default 'store',
  add column if not exists origin_city text;

comment on column public.products.dispatch_mode is 'store: despacha Eluna; supplier: proveedor envía al cliente';
comment on column public.products.origin_city is 'Ciudad origen (uso interno). Por defecto Facatativá en productos store';

update public.products
set origin_city = 'Facatativá'
where dispatch_mode = 'store' and (origin_city is null or origin_city = '');
