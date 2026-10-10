-- Factura en tienda: dirección, correo, descuento, envío, medio de pago y tipo de venta.
-- El inventario se descuenta al crear la factura (misma función de venta física).

alter table public.retail_sales
  add column if not exists customer_email text,
  add column if not exists customer_address text,
  add column if not exists discount_amount numeric(12, 2) not null default 0,
  add column if not exists shipping_cost numeric(12, 2) not null default 0,
  add column if not exists payment_channel text,
  add column if not exists sale_kind text not null default 'detal';

drop function if exists public.create_retail_sale(uuid, uuid, text, text, public.retail_payment_mode, text, jsonb);

create or replace function public.create_retail_sale(
  p_sale_id uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_payment_mode public.retail_payment_mode,
  p_notes text,
  p_items jsonb,
  p_customer_email text default null,
  p_customer_address text default null,
  p_discount numeric default 0,
  p_shipping numeric default 0,
  p_amount_paid numeric default null,
  p_payment_channel text default null,
  p_sale_kind text default 'detal'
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
  v_unit_price numeric(12, 2);
  v_product_name text;
  v_subtotal numeric(12, 2) := 0;
  v_line_total numeric(12, 2);
  v_customer_id uuid := p_customer_id;
  v_status public.retail_sale_status := 'activa';
  v_discount numeric(12, 2);
  v_shipping numeric(12, 2);
  v_total numeric(12, 2);
  v_paid numeric(12, 2);
  v_remaining numeric(12, 2);
  v_kind text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'empty_sale'; end if;

  if v_customer_id is null and coalesce(trim(p_customer_name), '') = '' then
    raise exception 'customer_required';
  end if;

  if v_customer_id is null then
    v_customer_id := public.upsert_store_customer(
      null, p_customer_name, p_customer_phone, p_customer_email, null
    );
  elsif coalesce(trim(p_customer_email), '') <> '' then
    update public.store_customers
    set email = trim(p_customer_email)
    where id = v_customer_id;
  end if;

  v_kind := case when p_sale_kind = 'mayorista' then 'mayorista' else 'detal' end;

  insert into public.retail_sales (
    id, sold_by, customer_id, customer_name, customer_phone, customer_email, customer_address,
    payment_mode, payment_channel, sale_kind, status,
    subtotal, discount_amount, shipping_cost, total, amount_paid, notes, inventory_applied
  ) values (
    p_sale_id, auth.uid(), v_customer_id,
    nullif(trim(p_customer_name), ''), nullif(trim(p_customer_phone), ''),
    nullif(trim(p_customer_email), ''), nullif(trim(p_customer_address), ''),
    p_payment_mode, nullif(trim(p_payment_channel), ''), v_kind,
    'activa', 0, 0, 0, 0, 0, nullif(trim(p_notes), ''), false
  );

  for item in select * from jsonb_array_elements(p_items) loop
    v_product_id := (item->>'product_id')::uuid;
    v_variant_id := nullif(item->>'variant_id', '')::uuid;
    v_qty := (item->>'quantity')::integer;
    v_unit_price := public.round_cop_up((item->>'unit_price')::numeric);

    select p.name into v_product_name from public.products p where p.id = v_product_id and p.is_active = true;
    if not found then raise exception 'product_not_found'; end if;

    v_line_total := public.round_cop_up(v_unit_price * v_qty);
    v_subtotal := v_subtotal + v_line_total;

    insert into public.retail_sale_items (
      retail_sale_id, product_id, variant_id, size_label, color_label,
      product_name, unit_price, quantity, line_total
    ) values (
      p_sale_id, v_product_id, v_variant_id,
      nullif(item->>'size_label', ''), nullif(item->>'color_label', ''),
      coalesce(nullif(item->>'product_name', ''), v_product_name),
      v_unit_price, v_qty, v_line_total
    );

    perform public.decrement_physical_warehouse_stock(v_product_id, v_variant_id, v_qty);
  end loop;

  v_subtotal := public.round_cop_up(v_subtotal);
  v_discount := least(v_subtotal, greatest(0, ceil(coalesce(p_discount, 0))));
  v_shipping := greatest(0, ceil(coalesce(p_shipping, 0)));
  v_total := greatest(0, ceil(v_subtotal - v_discount + v_shipping));
  v_paid := least(v_total, greatest(0, ceil(coalesce(p_amount_paid, case when p_payment_mode = 'contado' then v_total else 0 end))));
  v_remaining := greatest(0, v_total - v_paid);

  if v_remaining = 0 then
    v_status := 'pagada';
    perform public.add_customer_ledger_entry(
      v_customer_id, 'venta_contado', 0, p_sale_id,
      'Factura de contado — ' || coalesce(nullif(trim(p_customer_name), ''), 'Cliente')
    );
  else
    v_status := 'activa';
    perform public.add_customer_ledger_entry(
      v_customer_id, 'credito', v_remaining, p_sale_id,
      'Saldo de factura — ' || coalesce(nullif(trim(p_customer_name), ''), 'Cliente')
    );
  end if;

  update public.retail_sales
  set subtotal = v_subtotal,
      discount_amount = v_discount,
      shipping_cost = v_shipping,
      total = v_total,
      amount_paid = v_paid,
      status = v_status,
      payment_mode = case when v_remaining = 0 then 'contado'::public.retail_payment_mode else 'credito'::public.retail_payment_mode end,
      inventory_applied = true,
      customer_id = v_customer_id
  where id = p_sale_id;

  return p_sale_id;
end;
$$;

grant execute on function public.create_retail_sale(
  uuid, uuid, text, text, public.retail_payment_mode, text, jsonb,
  text, text, numeric, numeric, numeric, text, text
) to authenticated;
