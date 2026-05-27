-- Colores en variantes + color_options en productos
alter table public.products
  add column if not exists use_colors boolean not null default false,
  add column if not exists color_options text[] not null default '{}';

alter table public.product_variants
  add column if not exists color_label text not null default '';

alter table public.order_items
  add column if not exists color_label text;

alter table public.product_variants
  drop constraint if exists product_variants_product_id_size_label_key;

alter table public.product_variants
  drop constraint if exists product_variants_product_size_color_key;

alter table public.product_variants
  add constraint product_variants_product_size_color_key
  unique (product_id, size_label, color_label);

-- Checkout: guardar color en líneas de pedido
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
      order_id, product_id, variant_id, size_label, color_label,
      product_name, unit_price, quantity, line_total
    ) values (
      p_order_id,
      v_product_id,
      v_variant_id,
      nullif(item->>'size_label', ''),
      nullif(item->>'color_label', ''),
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
