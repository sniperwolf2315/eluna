-- Función para sumar/restar stock en una bodega física.
-- El formulario de producto la usa al registrar existencias fuera de la tienda virtual.

create or replace function public.apply_warehouse_stock_delta(
  p_warehouse_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_delta integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_qty integer := 0;
begin
  if p_warehouse_id is null then
    raise exception 'warehouse_required';
  end if;
  if p_delta = 0 then
    return;
  end if;

  if p_variant_id is null then
    select id, quantity into v_id, v_qty
    from public.warehouse_stock
    where warehouse_id = p_warehouse_id
      and product_id = p_product_id
      and variant_id is null
    for update;
  else
    select id, quantity into v_id, v_qty
    from public.warehouse_stock
    where warehouse_id = p_warehouse_id
      and product_id = p_product_id
      and variant_id = p_variant_id
    for update;
  end if;

  if not found then
    if p_delta < 0 then
      raise exception 'insufficient_stock';
    end if;
    insert into public.warehouse_stock (warehouse_id, product_id, variant_id, quantity)
    values (p_warehouse_id, p_product_id, p_variant_id, p_delta);
    return;
  end if;

  if v_qty + p_delta < 0 then
    raise exception 'insufficient_stock';
  end if;

  update public.warehouse_stock
  set quantity = v_qty + p_delta, updated_at = now()
  where id = v_id;
end;
$$;

grant execute on function public.apply_warehouse_stock_delta(uuid, uuid, uuid, integer) to authenticated;
