-- =============================================================================
-- ELUNA — Hacer administrador a un usuario
-- Ejecutar después de schema.sql y de registrarte en Authentication → Users
-- =============================================================================

update public.profiles
set is_admin = true
where id = (
  select id from auth.users where email = 'carvilf@gmail.com'
);
