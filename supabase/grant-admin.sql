-- =============================================================================
-- Dar rol admin a uno o más correos (misma cuenta en Authentication)
-- Ejecutar en Supabase → SQL Editor (PROD o DEV según el proyecto)
-- =============================================================================

-- Añade el correo de tu compañero en la lista:
update public.profiles
set is_admin = true
where id in (
  select id from auth.users
  where lower(email) in (
    lower('carvilf@gmail.com'),
    lower('holaeluna@gmail.com'),
    lower('CORREO_DE_TU_COMPANERO@ejemplo.com')
  )
);

-- Verificar quién es admin:
select u.email, p.is_admin, p.full_name
from auth.users u
left join public.profiles p on p.id = u.id
order by u.email;
