-- Departamento y municipio de envío en pedidos (SQL Editor)

alter table public.orders
  add column if not exists shipping_department text,
  add column if not exists shipping_municipality text;

-- Rellenar pedidos antiguos
update public.orders
set
  shipping_municipality = coalesce(shipping_municipality, shipping_city),
  shipping_department = coalesce(
    shipping_department,
    case
      when shipping_city in (
        'Bogotá', 'Soacha', 'Chía', 'Cajicá', 'Zipaquirá', 'Mosquera', 'Funza',
        'Madrid', 'Facatativá', 'Fusagasugá', 'Girardot', 'La Mesa', 'Silvania', 'Pacho'
      ) then 'Cundinamarca'
      when shipping_city in ('Medellín', 'Bello', 'Envigado', 'Itagüí') then 'Antioquia'
      when shipping_city in ('Cali', 'Palmira', 'Yumbo') then 'Valle del Cauca'
      else 'Cundinamarca'
    end
  )
where shipping_municipality is null or shipping_department is null;

do $$ begin
  alter table public.orders alter column shipping_department set not null;
  alter table public.orders alter column shipping_municipality set not null;
exception when others then null;
end $$;

-- Mantener shipping_city = municipio (compatibilidad envíos)
update public.orders
set shipping_city = shipping_municipality
where shipping_city is distinct from shipping_municipality;

-- Cambiar columnas de retorno: hay que eliminar la función antes
drop function if exists public.get_order_for_customer(uuid, text);

create function public.get_order_for_customer(p_order_id uuid, p_email text)
returns table (
  id uuid,
  user_id uuid,
  status public.order_status,
  customer_name text,
  customer_email text,
  customer_phone text,
  shipping_address text,
  shipping_department text,
  shipping_municipality text,
  shipping_city text,
  shipping_notes text,
  subtotal numeric,
  shipping_cost numeric,
  total numeric,
  payment_reference text,
  payment_provider text,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    o.id, o.user_id, o.status, o.customer_name, o.customer_email,
    o.customer_phone, o.shipping_address, o.shipping_department, o.shipping_municipality,
    o.shipping_city, o.shipping_notes, o.subtotal, o.shipping_cost, o.total,
    o.payment_reference, o.payment_provider, o.created_at, o.updated_at
  from public.orders o
  where o.id = p_order_id
    and lower(trim(o.customer_email)) = lower(trim(p_email));
$$;

grant execute on function public.get_order_for_customer(uuid, text) to anon, authenticated;
