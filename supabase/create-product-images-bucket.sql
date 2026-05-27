-- Crea el bucket público product-images (idempotente)
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update
set public = excluded.public,
    name = excluded.name;
