-- =============================================================================
-- ELUNA — Hacer administrador a un usuario
-- Ejecutar después de schema.sql y de registrarte en Authentication → Users
-- =============================================================================

-- Ajusta el correo si usas otro usuario en Authentication
update public.profiles
set is_admin = true
where id in (
  select id from auth.users
  where lower(email) in (
    lower('carvilf@gmail.com'),
    lower('holaeluna@gmail.com')
  )
);
