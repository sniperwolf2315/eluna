-- Después de crear tu usuario en Supabase Auth (Authentication → Users → Add user)
-- reemplaza TU_EMAIL@ejemplo.com y ejecuta:

update public.profiles
set is_admin = true
where id = (
  select id from auth.users where email = 'TU_EMAIL@ejemplo.com'
);
