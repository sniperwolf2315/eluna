-- Marcar usuario como vendedor (ventas físicas / apartados)
-- Ejecutar en SQL Editor cambiando el correo.

update public.profiles
set is_vendor = true
where id = (
  select id from auth.users where email = 'fanny@pruebas.com'
);

-- Verificar:
-- select u.email, p.full_name, p.is_admin, p.is_vendor
-- from auth.users u
-- join public.profiles p on p.id = u.id;
