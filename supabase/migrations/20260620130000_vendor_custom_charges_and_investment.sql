-- Cargos personalizados a vendedores (sin producto en catálogo),
-- edición de movimientos de cartera e inversión en mercancía en contabilidad.
-- Requiere: 20260620120000_add_inversion_mercancia_enum.sql

-- Recalcular saldos de cartera desde el primer movimiento
create or replace function public.recalculate_vendor_account_balances(p_vendor_id uuid)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance numeric(12, 2) := 0;
  r record;
begin
  for r in
    select id, amount
    from public.vendor_ledger
    where vendor_id = p_vendor_id
    order by created_at asc, id asc
  loop
    v_balance := v_balance + r.amount;
    if v_balance < 0 then
      raise exception 'payment_exceeds_balance';
    end if;
    update public.vendor_ledger
    set balance_after = v_balance
    where id = r.id;
  end loop;

  update public.vendor_accounts
  set balance_owed = v_balance
  where vendor_id = p_vendor_id;

  return v_balance;
end;
$$;

-- Cargo manual a vendedor (producto fuera de catálogo u otro concepto)
create or replace function public.assign_vendor_custom_charge(
  p_vendor_id uuid,
  p_amount numeric,
  p_description text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_charge_id uuid := gen_random_uuid();
  v_amount numeric(12, 2);
  v_credit_limit numeric(12, 2);
  v_balance numeric(12, 2);
  v_is_vendor boolean;
  v_desc text;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  v_amount := public.round_cop_up(p_amount);
  if v_amount <= 0 then
    raise exception 'invalid_amount';
  end if;

  v_desc := trim(coalesce(p_description, ''));
  if v_desc = '' then
    raise exception 'description_required';
  end if;

  select is_vendor into v_is_vendor
  from public.profiles
  where id = p_vendor_id;

  if not coalesce(v_is_vendor, false) then
    raise exception 'not_a_vendor';
  end if;

  perform public.ensure_vendor_account(p_vendor_id);

  select balance_owed, credit_limit
  into v_balance, v_credit_limit
  from public.vendor_accounts
  where vendor_id = p_vendor_id
  for update;

  if v_credit_limit is not null and (v_balance + v_amount) > v_credit_limit then
    raise exception 'credit_limit_exceeded';
  end if;

  perform public.add_vendor_ledger_entry(
    p_vendor_id,
    'asignacion',
    v_amount,
    v_charge_id,
    v_desc
  );

  return v_charge_id;
end;
$$;

-- Editar descripción y/o monto de un movimiento de cartera (admin)
create or replace function public.update_vendor_ledger_entry(
  p_ledger_id uuid,
  p_description text default null,
  p_amount numeric default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry public.vendor_ledger%rowtype;
  v_new_amount numeric(12, 2);
  v_credit_limit numeric(12, 2);
  v_balance numeric(12, 2);
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select * into v_entry
  from public.vendor_ledger
  where id = p_ledger_id;

  if not found then
    raise exception 'ledger_entry_not_found';
  end if;

  if p_amount is not null then
    v_new_amount := public.round_cop_up(p_amount);
    if v_new_amount <= 0 then
      raise exception 'invalid_amount';
    end if;
  end if;

  perform public.ensure_vendor_account(v_entry.vendor_id);

  select balance_owed, credit_limit
  into v_balance, v_credit_limit
  from public.vendor_accounts
  where vendor_id = v_entry.vendor_id
  for update;

  if p_description is not null and trim(p_description) <> '' then
    update public.vendor_ledger
    set description = trim(p_description)
    where id = p_ledger_id;
  end if;

  if p_amount is not null and v_new_amount <> v_entry.amount then
    update public.vendor_ledger
    set amount = v_new_amount
    where id = p_ledger_id;

    v_balance := public.recalculate_vendor_account_balances(v_entry.vendor_id);

    if v_credit_limit is not null and v_balance > v_credit_limit then
      raise exception 'credit_limit_exceeded';
    end if;
  end if;
end;
$$;

-- Reporte contable: incluir inversión en mercancía como métrica visible
create or replace function public.get_accounting_report(
  p_from date default null,
  p_to date default null,
  p_group_by text default 'day'
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from timestamptz;
  v_to timestamptz;
  v_trunc text;
  v_to_date date;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  v_from := coalesce(p_from, current_date - interval '30 days')::timestamptz;
  v_to_date := coalesce(p_to, current_date);
  v_to := (v_to_date + interval '1 day')::timestamptz;
  v_trunc := case p_group_by
    when 'week' then 'week'
    when 'month' then 'month'
    else 'day'
  end;

  return json_build_object(
    'from', v_from::date,
    'to', v_to_date,
    'summary', json_build_object(
      'online_sales', coalesce((
        select sum(o.total) from public.orders o
        where o.status in ('pagado', 'enviado', 'entregado')
          and o.created_at >= v_from and o.created_at < v_to
      ), 0),
      'retail_cash', coalesce((
        select sum(rs.total) from public.retail_sales rs
        where rs.payment_mode = 'contado' and rs.status = 'pagada'
          and rs.created_at >= v_from and rs.created_at < v_to
      ), 0),
      'customer_payments', coalesce((
        select sum(abs(cl.amount)) from public.customer_ledger cl
        where cl.entry_type = 'abono' and cl.created_at >= v_from and cl.created_at < v_to
      ), 0),
      'vendor_payments', coalesce((
        select sum(abs(vl.amount)) from public.vendor_ledger vl
        where vl.entry_type = 'abono' and vl.created_at >= v_from and vl.created_at < v_to
      ), 0),
      'merchandise_investment', coalesce((
        select sum(be.amount) from public.business_expenses be
        where be.expense_type = 'inversion_mercancia'
          and be.expense_date >= v_from::date and be.expense_date <= v_to_date
      ), 0),
      'expenses_total', coalesce((
        select sum(be.amount) from public.business_expenses be
        where be.expense_date >= v_from::date and be.expense_date <= v_to_date
      ), 0),
      'customer_debt', coalesce((select sum(balance_owed) from public.customer_accounts), 0),
      'vendor_debt', coalesce((select sum(balance_owed) from public.vendor_accounts), 0)
    ),
    'expenses_by_type', coalesce((
      select json_agg(row) from (
        select be.expense_type, sum(be.amount) as total
        from public.business_expenses be
        where be.expense_date >= v_from::date and be.expense_date <= v_to_date
        group by be.expense_type
      ) row
    ), '[]'::json),
    'income_series', coalesce((
      select json_agg(row order by row.period) from (
        select to_char(date_trunc(v_trunc, x.dt), 'YYYY-MM-DD') as period,
          sum(x.amount) as total
        from (
          select o.created_at as dt, o.total as amount from public.orders o
            where o.status in ('pagado','enviado','entregado') and o.created_at >= v_from and o.created_at < v_to
          union all
          select rs.created_at, rs.total from public.retail_sales rs
            where rs.payment_mode = 'contado' and rs.status = 'pagada' and rs.created_at >= v_from and rs.created_at < v_to
          union all
          select cl.created_at, abs(cl.amount) from public.customer_ledger cl
            where cl.entry_type = 'abono' and cl.created_at >= v_from and cl.created_at < v_to
          union all
          select vl.created_at, abs(vl.amount) from public.vendor_ledger vl
            where vl.entry_type = 'abono' and vl.created_at >= v_from and vl.created_at < v_to
        ) x
        group by date_trunc(v_trunc, x.dt)
      ) row
    ), '[]'::json),
    'expense_series', coalesce((
      select json_agg(row order by row.period) from (
        select to_char(date_trunc(v_trunc, be.expense_date::timestamptz), 'YYYY-MM-DD') as period,
          sum(be.amount) as total
        from public.business_expenses be
        where be.expense_date >= v_from::date and be.expense_date <= v_to_date
        group by date_trunc(v_trunc, be.expense_date::timestamptz)
      ) row
    ), '[]'::json),
    'recent_expenses', coalesce((
      select json_agg(row order by row.expense_date desc) from (
        select be.*, s.name as supplier_name
        from public.business_expenses be
        left join public.suppliers s on s.id = be.supplier_id
        where be.expense_date >= v_from::date and be.expense_date <= v_to_date
        order by be.expense_date desc limit 50
      ) row
    ), '[]'::json)
  );
end;
$$;

grant execute on function public.recalculate_vendor_account_balances(uuid) to authenticated;
grant execute on function public.assign_vendor_custom_charge(uuid, numeric, text) to authenticated;
grant execute on function public.update_vendor_ledger_entry(uuid, text, numeric) to authenticated;
