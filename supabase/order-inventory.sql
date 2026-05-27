-- =============================================================================
-- ELUNA — Inventario (solo bases existentes antes de 2026-05-26)
-- Instalaciones nuevas: todo está en schema.sql (no ejecutes este archivo).
-- Bases ya en prod/dev: migración en migrations/20260526120000_order_inventory.sql
-- =============================================================================

alter table public.orders
  add column if not exists inventory_applied boolean not null default false;

-- Descontar una línea (producto simple o variante por talla)
create or replace function public.decrement_stock_for_line(
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'invalid_quantity';
  end if;

  if p_variant_id is not null then
    update public.product_variants
    set stock = stock - p_quantity
    where id = p_variant_id
      and product_id = p_product_id
      and stock >= p_quantity;

    if not found then
      raise exception 'insufficient_stock';
    end if;
    return;
  end if;

  update public.products
  set stock = stock - p_quantity
  where id = p_product_id
    and stock >= p_quantity;

  if not found then
    raise exception 'insufficient_stock';
  end if;
end;
$$;

-- Devolver stock de una línea
create or replace function public.restore_stock_for_line(
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_quantity is null or p_quantity <= 0 then
    return;
  end if;

  if p_variant_id is not null then
    update public.product_variants
    set stock = stock + p_quantity
    where id = p_variant_id
      and product_id = p_product_id;
    return;
  end if;

  update public.products
  set stock = stock + p_quantity
  where id = p_product_id;
end;
$$;

-- Pedido completo (idempotente si ya aplicado)
create or replace function public.apply_order_inventory(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_applied boolean;
begin
  select inventory_applied into v_applied
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'order_not_found';
  end if;

  if v_applied then
    return;
  end if;

  for r in
    select product_id, variant_id, quantity
    from public.order_items
    where order_id = p_order_id
  loop
    perform public.decrement_stock_for_line(r.product_id, r.variant_id, r.quantity);
  end loop;

  update public.orders
  set inventory_applied = true
  where id = p_order_id;
end;
$$;

create or replace function public.restore_order_inventory(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_applied boolean;
begin
  select inventory_applied into v_applied
  from public.orders
  where id = p_order_id
  for update;

  if not found or not v_applied then
    return;
  end if;

  for r in
    select product_id, variant_id, quantity
    from public.order_items
    where order_id = p_order_id
  loop
    perform public.restore_stock_for_line(r.product_id, r.variant_id, r.quantity);
  end loop;

  update public.orders
  set inventory_applied = false
  where id = p_order_id;
end;
$$;

-- Checkout: crea pedido + ítems y descuenta inventario en una transacción
drop function if exists public.create_order_with_stock(
  uuid, uuid, text, text, text, text, text, text, text, text, numeric, numeric, text, numeric, jsonb
);

create or replace function public.create_order_with_stock(
  p_order_id uuid,
  p_user_id uuid,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_shipping_address text,
  p_shipping_department text,
  p_shipping_municipality text,
  p_shipping_city text,
  p_shipping_notes text,
  p_subtotal numeric,
  p_shipping_cost numeric,
  p_shipping_carrier text,
  p_total numeric,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  v_product_id uuid;
  v_variant_id uuid;
  v_qty integer;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_order';
  end if;

  insert into public.orders (
    id, user_id, status, customer_name, customer_email, customer_phone,
    shipping_address, shipping_department, shipping_municipality, shipping_city,
    shipping_notes, subtotal, shipping_cost, shipping_carrier, total,
    inventory_applied
  ) values (
    p_order_id, p_user_id, 'pendiente', p_customer_name, p_customer_email, p_customer_phone,
    p_shipping_address, p_shipping_department, p_shipping_municipality, p_shipping_city,
    p_shipping_notes, p_subtotal, p_shipping_cost, p_shipping_carrier, p_total,
    false
  );

  for item in select * from jsonb_array_elements(p_items) loop
    v_product_id := (item->>'product_id')::uuid;
    v_variant_id := nullif(item->>'variant_id', '')::uuid;
    v_qty := (item->>'quantity')::integer;

    insert into public.order_items (
      order_id, product_id, variant_id, size_label,
      product_name, unit_price, quantity, line_total
    ) values (
      p_order_id,
      v_product_id,
      v_variant_id,
      nullif(item->>'size_label', ''),
      item->>'product_name',
      (item->>'unit_price')::numeric,
      v_qty,
      (item->>'line_total')::numeric
    );

    perform public.decrement_stock_for_line(v_product_id, v_variant_id, v_qty);
  end loop;

  update public.orders
  set inventory_applied = true
  where id = p_order_id;

  return p_order_id;
end;
$$;

grant execute on function public.create_order_with_stock(
  uuid, uuid, text, text, text, text, text, text, text, text, numeric, numeric, text, numeric, jsonb
) to anon, authenticated;

grant execute on function public.apply_order_inventory(uuid) to authenticated;
grant execute on function public.restore_order_inventory(uuid) to authenticated;

-- Admin: al cancelar, devuelve inventario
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
