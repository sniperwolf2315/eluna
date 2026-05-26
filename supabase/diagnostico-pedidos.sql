-- Diagnóstico: por qué no se ven pedidos en Admin
-- Ejecutar en Supabase SQL Editor

-- 1) ¿Hay pedidos en la tabla?
select count(*) as total_pedidos from public.orders;

-- 2) ¿Quién es admin?
select u.email, p.is_admin, p.id
from auth.users u
left join public.profiles p on p.id = u.id
order by u.created_at desc;

-- 3) Últimos pedidos (solo funciona como postgres/service role en SQL Editor)
select id, status, customer_email, total, created_at
from public.orders
order by created_at desc
limit 10;
