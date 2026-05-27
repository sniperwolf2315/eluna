-- =============================================================================
-- ELUNA — Hacer administrador a un usuario
-- Ejecutar después de schema.sql y de registrarte en Authentication → Users
-- =============================================================================

-- Ajusta los correos o usa grant-admin.sql para más usuarios
update public.profiles
set is_admin = true
where id in (
  select id from auth.users
  where lower(email) in (
    lower('carvilf@gmail.com'),
    lower('holaeluna@gmail.com')
  )
);

-- Comprobar admins:
-- select u.email, p.is_admin from auth.users u join public.profiles p on p.id = u.id;
