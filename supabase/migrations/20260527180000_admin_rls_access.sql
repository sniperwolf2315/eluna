-- Admins: leer todos los perfiles y todos los colores del catálogo

drop policy if exists "profiles_admin_select" on public.profiles;
create policy "profiles_admin_select"
  on public.profiles
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "catalog_colors_public_read" on public.catalog_colors;
create policy "catalog_colors_public_read"
  on public.catalog_colors for select
  using (is_active = true or public.is_admin());
