-- Si add-shipping-location.sql falló en la función, ejecuta SOLO este archivo.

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
