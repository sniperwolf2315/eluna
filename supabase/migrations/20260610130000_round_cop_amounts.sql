-- Montos COP: redondeo superior, mínimo $50, sin centavos

create or replace function public.round_cop_up(p_amount numeric)
returns numeric
language sql
immutable
as $$
  select case
    when p_amount is null or p_amount <= 0 then 0::numeric
    else greatest(50, ceil(p_amount))::numeric(12, 2)
  end;
$$;

-- Actualizar asignación a vendedor
create or replace function public.assign_vendor_stock(
  p_vendor_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unit_cost numeric(12, 2);
  v_product_name text;
  v_line_total numeric(12, 2);
  v_credit_limit numeric(12, 2);
  v_balance numeric(12, 2);
  v_assignment_id uuid := gen_random_uuid();
  v_is_vendor boolean;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'invalid_quantity';
  end if;

  select is_vendor into v_is_vendor
  from public.profiles
  where id = p_vendor_id;

  if not coalesce(v_is_vendor, false) then
    raise exception 'not_a_vendor';
  end if;

  select p.name, public.round_cop_up(coalesce(p.vendor_price, p.price))
  into v_product_name, v_unit_cost
  from public.products p
  where p.id = p_product_id and p.is_active = true;

  if not found then
    raise exception 'product_not_found';
  end if;

  v_line_total := public.round_cop_up(v_unit_cost * p_quantity);

  perform public.ensure_vendor_account(p_vendor_id);

  select balance_owed, credit_limit
  into v_balance, v_credit_limit
  from public.vendor_accounts
  where vendor_id = p_vendor_id
  for update;

  if v_credit_limit is not null and (v_balance + v_line_total) > v_credit_limit then
    raise exception 'credit_limit_exceeded';
  end if;

  update public.vendor_stock
  set quantity = quantity + p_quantity,
      unit_cost = v_unit_cost
  where vendor_id = p_vendor_id
    and product_id = p_product_id
    and (
      (variant_id is null and p_variant_id is null)
      or variant_id = p_variant_id
    );

  if not found then
    insert into public.vendor_stock (vendor_id, product_id, variant_id, quantity, unit_cost)
    values (p_vendor_id, p_product_id, p_variant_id, p_quantity, v_unit_cost);
  end if;

  perform public.add_vendor_ledger_entry(
    p_vendor_id,
    'asignacion',
    v_line_total,
    v_assignment_id,
    coalesce(
      nullif(trim(p_notes), ''),
      'Asignación: ' || v_product_name || ' × ' || p_quantity
    )
  );

  return v_assignment_id;
end;
$$;

-- Abonos con monto normalizado
create or replace function public.record_vendor_payment(
  p_vendor_id uuid,
  p_amount numeric,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment_id uuid := gen_random_uuid();
  v_amount numeric(12, 2);
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  v_amount := public.round_cop_up(p_amount);
  if v_amount <= 0 then
    raise exception 'invalid_amount';
  end if;

  perform public.add_vendor_ledger_entry(
    p_vendor_id,
    'abono',
    -v_amount,
    v_payment_id,
    coalesce(nullif(trim(p_notes), ''), 'Abono a cartera')
  );

  return v_payment_id;
end;
$$;
