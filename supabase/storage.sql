-- =============================================================================
-- ELUNA — Storage (ejecutar después de schema.sql)
-- =============================================================================
-- Crea bucket + políticas. Alternativa manual: Dashboard → Storage → product-images (público)
-- =============================================================================

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update
set public = excluded.public,
    name = excluded.name;

drop policy if exists "product_images_public_read" on storage.objects;
drop policy if exists "product_images_admin_upload" on storage.objects;
drop policy if exists "product_images_admin_update" on storage.objects;
drop policy if exists "product_images_admin_delete" on storage.objects;

create policy "product_images_public_read"
  on storage.objects for select
  using (bucket_id = 'product-images');

create policy "product_images_admin_upload"
  on storage.objects for insert
  with check (
    bucket_id = 'product-images'
    and public.is_admin()
  );

create policy "product_images_admin_update"
  on storage.objects for update
  using (bucket_id = 'product-images' and public.is_admin());

create policy "product_images_admin_delete"
  on storage.objects for delete
  using (bucket_id = 'product-images' and public.is_admin());
