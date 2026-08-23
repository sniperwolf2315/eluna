-- =============================================================================
-- Dashboard gerencial admin (diario / semanal / mensual + comparativas)
-- NO toca usuarios, colores, tallas ni catálogo.
-- =============================================================================

create or replace function public.erp_period_snapshot(p_from date, p_to date)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from timestamptz;
  v_to timestamptz;
  v_online numeric := 0;
  v_retail_cash numeric := 0;
  v_retail_credit numeric := 0;
  v_vendor_sales numeric := 0;
  v_customer_payments numeric := 0;
  v_vendor_payments numeric := 0;
  v_supplier numeric := 0;
  v_operating numeric := 0;
  v_expenses numeric := 0;
  v_sales numeric := 0;
  v_tickets integer := 0;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  v_from := p_from::timestamp at time zone 'America/Bogota';
  v_to := (p_to + 1)::timestamp at time zone 'America/Bogota';

  select coalesce(sum(o.total), 0), count(*) into v_online, v_tickets
  from public.orders o
  where o.status in ('pagado', 'enviado', 'entregado')
    and o.created_at >= v_from and o.created_at < v_to;

  select v_tickets + count(*) into v_tickets
  from public.retail_sales rs
  where rs.status in ('pagada', 'activa')
    and rs.created_at >= v_from and rs.created_at < v_to;

  select coalesce(sum(rs.total), 0) into v_retail_cash
  from public.retail_sales rs
  where rs.payment_mode = 'contado' and rs.status = 'pagada'
    and rs.created_at >= v_from and rs.created_at < v_to;

  select coalesce(sum(rs.total), 0) into v_retail_credit
  from public.retail_sales rs
  where rs.payment_mode = 'credito' and rs.status in ('activa', 'pagada')
    and rs.created_at >= v_from and rs.created_at < v_to;

  if to_regclass('public.vendor_sales') is not null then
    select coalesce(sum(vs.total), 0) into v_vendor_sales
    from public.vendor_sales vs
    where vs.status = 'confirmado'
      and vs.created_at >= v_from and vs.created_at < v_to;
    select v_tickets + count(*) into v_tickets
    from public.vendor_sales vs
    where vs.status = 'confirmado'
      and vs.created_at >= v_from and vs.created_at < v_to;
  end if;

  select coalesce(sum(abs(cl.amount)), 0) into v_customer_payments
  from public.customer_ledger cl
  where cl.entry_type = 'abono' and cl.created_at >= v_from and cl.created_at < v_to;

  select coalesce(sum(abs(vl.amount)), 0) into v_vendor_payments
  from public.vendor_ledger vl
  where vl.entry_type = 'abono' and vl.created_at >= v_from and vl.created_at < v_to;

  select coalesce(sum(be.amount), 0) into v_supplier
  from public.business_expenses be
  where be.expense_type in ('proveedor', 'inversion_mercancia')
    and be.expense_date >= p_from and be.expense_date <= p_to;

  select coalesce(sum(be.amount), 0) into v_operating
  from public.business_expenses be
  where be.expense_type not in ('proveedor', 'inversion_mercancia')
    and be.expense_date >= p_from and be.expense_date <= p_to;

  v_expenses := v_supplier + v_operating;
  v_sales := v_online + v_retail_cash + v_retail_credit + v_vendor_sales;

  return json_build_object(
    'from', p_from,
    'to', p_to,
    'sales', v_sales,
    'online_sales', v_online,
    'retail_cash', v_retail_cash,
    'retail_credit', v_retail_credit,
    'vendor_sales', v_vendor_sales,
    'collections', v_customer_payments + v_vendor_payments,
    'supplier_payments', v_supplier,
    'operating_expenses', v_operating,
    'expenses', v_expenses,
    'profit', v_sales - v_expenses,
    'tickets', v_tickets
  );
end;
$$;

create or replace function public.get_admin_dashboard()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date;
  v_week_start date;
  v_month_start date;
  v_prev_month_start date;
  v_prev_month_end date;
  v_days_elapsed integer;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  v_today := (timezone('America/Bogota', now()))::date;
  v_week_start := v_today - ((extract(isodow from v_today)::integer) - 1);
  v_month_start := date_trunc('month', v_today)::date;
  v_days_elapsed := v_today - v_month_start;
  v_prev_month_start := (v_month_start - interval '1 month')::date;
  -- Mismos días transcurridos, sin pasarse del mes anterior (feb vs mar).
  v_prev_month_end := least(
    (v_prev_month_start + v_days_elapsed)::date,
    (v_month_start - 1)
  );

  return json_build_object(
    'as_of', v_today,
    'timezone', 'America/Bogota',
    'today', public.erp_period_snapshot(v_today, v_today),
    'yesterday', public.erp_period_snapshot(v_today - 1, v_today - 1),
    'week', public.erp_period_snapshot(v_week_start, v_today),
    'prev_week', public.erp_period_snapshot(v_week_start - 7, v_today - 7),
    'month', public.erp_period_snapshot(v_month_start, v_today),
    'prev_month', public.erp_period_snapshot(v_prev_month_start, v_prev_month_end),
    'last_7', public.erp_period_snapshot(v_today - 6, v_today),
    'prev_7', public.erp_period_snapshot(v_today - 13, v_today - 7),
    'debts', json_build_object(
      'customer', coalesce((select sum(balance_owed) from public.customer_accounts), 0),
      'vendor', coalesce((select sum(balance_owed) from public.vendor_accounts), 0)
    ),
    'stock', json_build_object(
      'zero_variants', coalesce((
        select count(*) from public.product_variants pv
        join public.products p on p.id = pv.product_id
        where p.is_active and pv.stock <= 0
      ), 0),
      'low_variants', coalesce((
        select count(*) from public.product_variants pv
        join public.products p on p.id = pv.product_id
        where p.is_active and pv.stock > 0 and pv.stock <= 2
      ), 0)
    ),
    'daily', coalesce((
      select json_agg(snap order by day)
      from (
        select d::date as day, public.erp_period_snapshot(d::date, d::date) as snap
        from generate_series(v_today - 13, v_today, interval '1 day') as d
      ) s
    ), '[]'::json),
    'weekly', coalesce((
      select json_agg(snap order by week_start)
      from (
        select
          w::date as week_start,
          public.erp_period_snapshot(
            w::date,
            least((w + interval '6 day')::date, v_today)
          ) as snap
        from generate_series(v_week_start - 49, v_week_start, interval '7 day') as w
      ) s
    ), '[]'::json),
    'top_products', coalesce((
      select json_agg(row)
      from (
        select x.product_name, sum(x.quantity) as quantity, sum(x.line_total) as total
        from (
          select oi.product_name, oi.quantity, oi.line_total
          from public.order_items oi
          join public.orders o on o.id = oi.order_id
          where o.status in ('pagado', 'enviado', 'entregado')
            and o.created_at >= (v_month_start::timestamp at time zone 'America/Bogota')
            and o.created_at < ((v_today + 1)::timestamp at time zone 'America/Bogota')
          union all
          select rsi.product_name, rsi.quantity, rsi.line_total
          from public.retail_sale_items rsi
          join public.retail_sales rs on rs.id = rsi.retail_sale_id
          where rs.status in ('pagada', 'activa')
            and rs.created_at >= (v_month_start::timestamp at time zone 'America/Bogota')
            and rs.created_at < ((v_today + 1)::timestamp at time zone 'America/Bogota')
          union all
          select vsi.product_name, vsi.quantity, vsi.line_total
          from public.vendor_sale_items vsi
          join public.vendor_sales vs on vs.id = vsi.vendor_sale_id
          where vs.status = 'confirmado'
            and vs.created_at >= (v_month_start::timestamp at time zone 'America/Bogota')
            and vs.created_at < ((v_today + 1)::timestamp at time zone 'America/Bogota')
        ) x
        group by x.product_name
        order by sum(x.line_total) desc
        limit 6
      ) row
    ), '[]'::json)
  );
end;
$$;

revoke all on function public.erp_period_snapshot(date, date) from public, anon;
revoke all on function public.get_admin_dashboard() from public, anon;
grant execute on function public.erp_period_snapshot(date, date) to authenticated;
grant execute on function public.get_admin_dashboard() to authenticated;
