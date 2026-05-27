-- Pedidos visibles en panel admin + RPC seguro
-- Instalaciones nuevas: incluido en schema.sql. Solo ejecutar si tu BD es anterior.
-- Si usas inventario, aplica order-inventory.sql o migrations/20260526120000_order_inventory.sql

drop policy if exists "orders_admin_select" on public.orders;
create policy "orders_admin_select"
  on public.orders
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "order_items_admin_select" on public.order_items;
create policy "order_items_admin_select"
  on public.order_items
  for select
  to authenticated
  using (public.is_admin());

drop function if exists public.get_orders_for_admin();

create function public.get_orders_for_admin()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  result json;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select coalesce(
    json_agg(
      json_build_object(
        'id', o.id,
        'user_id', o.user_id,
        'status', o.status,
        'customer_name', o.customer_name,
        'customer_email', o.customer_email,
        'customer_phone', o.customer_phone,
        'shipping_address', o.shipping_address,
        'shipping_department', o.shipping_department,
        'shipping_municipality', o.shipping_municipality,
        'shipping_city', o.shipping_city,
        'shipping_notes', o.shipping_notes,
        'subtotal', o.subtotal,
        'shipping_cost', o.shipping_cost,
        'total', o.total,
        'shipping_carrier', o.shipping_carrier,
        'payment_reference', o.payment_reference,
        'payment_provider', o.payment_provider,
        'created_at', o.created_at,
        'updated_at', o.updated_at,
        'order_items', coalesce(
          (
            select json_agg(oi order by oi.product_name)
            from public.order_items oi
            where oi.order_id = o.id
          ),
          '[]'::json
        )
      )
      order by o.created_at desc
    ),
    '[]'::json
  )
  into result
  from public.orders o;

  return result;
end;
$$;

grant execute on function public.get_orders_for_admin() to authenticated;

-- Actualizar estado (panel admin)
drop policy if exists "orders_admin_update" on public.orders;
create policy "orders_admin_update"
  on public.orders
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop function if exists public.update_order_status_admin(uuid, public.order_status);

create or replace function public.update_order_status_admin(
  p_order_id uuid,
  p_status public.order_status
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current public.order_status;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select status into v_current
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'order_not_found';
  end if;

  if p_status = 'cancelado' and v_current is distinct from 'cancelado' then
    perform public.restore_order_inventory(p_order_id);
  end if;

  update public.orders
  set status = p_status
  where id = p_order_id;
end;
$$;

grant execute on function public.update_order_status_admin(uuid, public.order_status) to authenticated;
