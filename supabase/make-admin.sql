-- Ejecutar después de crear el usuario en Authentication → Users
-- Email admin: carvilf@gmail.com

update public.profiles
set is_admin = true
where id = (
  select id from auth.users where email = 'carvilf@gmail.com'
);
