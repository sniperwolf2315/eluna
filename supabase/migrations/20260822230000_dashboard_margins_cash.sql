-- =============================================================================
-- Márgenes por venta (costo en líneas), ganancia bruta/neta y control de caja semanal.
-- NO toca usuarios, colores, tallas ni catálogo (solo agrega costo a líneas de venta).
-- =============================================================================

alter table public.order_items
  add column if not exists cost_price numeric(12, 2);

alter table public.retail_sale_items
  add column if not exists cost_price numeric(12, 2);

alter table public.vendor_sale_items
  add column if not exists cost_price numeric(12, 2);

comment on column public.order_items.cost_price is 'Costo de compra del producto al momento de la venta.';
comment on column public.retail_sale_items.cost_price is 'Costo de compra del producto al momento de la venta.';
comment on column public.vendor_sale_items.cost_price is 'Costo de compra (ELUNA), no el precio mayorista.';

create or replace function public.stamp_sale_line_cost_price()
returns trigger
language plpgsql
as $$
begin
  if new.product_id is not null and new.cost_price is null then
    select p.cost_price into new.cost_price
    from public.products p
    where p.id = new.product_id;
  end if;
  return new;
end;
$$;

drop trigger if exists order_items_stamp_cost on public.order_items;
create trigger order_items_stamp_cost
  before insert on public.order_items
  for each row execute function public.stamp_sale_line_cost_price();

drop trigger if exists retail_sale_items_stamp_cost on public.retail_sale_items;
create trigger retail_sale_items_stamp_cost
  before insert on public.retail_sale_items
  for each row execute function public.stamp_sale_line_cost_price();

drop trigger if exists vendor_sale_items_stamp_cost on public.vendor_sale_items;
create trigger vendor_sale_items_stamp_cost
  before insert on public.vendor_sale_items
  for each row execute function public.stamp_sale_line_cost_price();

create or replace function public.erp_cogs_between(p_from timestamptz, p_to timestamptz)
returns numeric
language sql
stable
set search_path = public
as $$
  select
    coalesce((
      select sum(oi.quantity * coalesce(oi.cost_price, p.cost_price, 0))
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      left join public.products p on p.id = oi.product_id
      where o.status in ('pagado', 'enviado', 'entregado')
        and o.created_at >= p_from and o.created_at < p_to
    ), 0)
    + coalesce((
      select sum(rsi.quantity * coalesce(rsi.cost_price, p.cost_price, 0))
      from public.retail_sale_items rsi
      join public.retail_sales rs on rs.id = rsi.retail_sale_id
      left join public.products p on p.id = rsi.product_id
      where rs.status in ('pagada', 'activa')
        and rs.created_at >= p_from and rs.created_at < p_to
    ), 0)
    + case when to_regclass('public.vendor_sale_items') is null then 0 else coalesce((
      select sum(vsi.quantity * coalesce(vsi.cost_price, p.cost_price, 0))
      from public.vendor_sale_items vsi
      join public.vendor_sales vs on vs.id = vsi.vendor_sale_id
      left join public.products p on p.id = vsi.product_id
      where vs.status = 'confirmado'
        and vs.created_at >= p_from and vs.created_at < p_to
    ), 0) end;
$$;

create table if not exists public.cash_week_history (
  week_start date primary key,
  week_end date not null,
  snapshot json not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.cash_week_history enable row level security;

drop policy if exists "cash_week_history_admin_all" on public.cash_week_history;
create policy "cash_week_history_admin_all"
  on public.cash_week_history for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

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
  v_income numeric := 0;
  v_cogs numeric := 0;
  v_gross numeric := 0;
  v_net numeric := 0;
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
  v_income := v_online + v_retail_cash + v_customer_payments + v_vendor_payments;
  v_cogs := public.erp_cogs_between(v_from, v_to);
  v_gross := v_sales - v_cogs;
  v_net := v_gross - v_operating;

  return json_build_object(
    'from', p_from,
    'to', p_to,
    'sales', v_sales,
    'online_sales', v_online,
    'retail_cash', v_retail_cash,
    'retail_credit', v_retail_credit,
    'vendor_sales', v_vendor_sales,
    'collections', v_customer_payments + v_vendor_payments,
    'income', v_income,
    'supplier_payments', v_supplier,
    'operating_expenses', v_operating,
    'expenses', v_expenses,
    'cogs', v_cogs,
    'gross_profit', v_gross,
    'net_profit', v_net,
    'profit', v_net,
    'cash_overspent', v_expenses > v_income,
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
  v_prev_month_end := least(
    (v_prev_month_start + v_days_elapsed)::date,
    (v_month_start - 1)
  );

  -- Histórico de semanas ya cerradas (lun–dom anteriores a la actual).
  insert into public.cash_week_history (week_start, week_end, snapshot)
  select
    w::date,
    (w + interval '6 day')::date,
    public.erp_period_snapshot(w::date, (w + interval '6 day')::date)
  from generate_series(v_week_start - interval '84 day', v_week_start - interval '7 day', interval '7 day') as w
  on conflict (week_start) do update
    set week_end = excluded.week_end,
        snapshot = excluded.snapshot,
        updated_at = now();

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
    'cash_weeks', coalesce((
      select json_agg(h.snapshot order by h.week_start)
      from public.cash_week_history h
    ), '[]'::json),
    'top_products', coalesce((
      select json_agg(row)
      from (
        select
          x.product_name,
          sum(x.quantity) as quantity,
          sum(x.line_total) as total,
          sum(x.cogs) as cogs,
          sum(x.line_total) - sum(x.cogs) as gross,
          case when sum(x.line_total) > 0
            then round(((sum(x.line_total) - sum(x.cogs)) / sum(x.line_total)) * 100, 1)
            else 0
          end as margin_pct
        from (
          select
            oi.product_name,
            oi.quantity,
            oi.line_total,
            oi.quantity * coalesce(oi.cost_price, p.cost_price, 0) as cogs
          from public.order_items oi
          join public.orders o on o.id = oi.order_id
          left join public.products p on p.id = oi.product_id
          where o.status in ('pagado', 'enviado', 'entregado')
            and o.created_at >= (v_month_start::timestamp at time zone 'America/Bogota')
            and o.created_at < ((v_today + 1)::timestamp at time zone 'America/Bogota')
          union all
          select
            rsi.product_name,
            rsi.quantity,
            rsi.line_total,
            rsi.quantity * coalesce(rsi.cost_price, p.cost_price, 0)
          from public.retail_sale_items rsi
          join public.retail_sales rs on rs.id = rsi.retail_sale_id
          left join public.products p on p.id = rsi.product_id
          where rs.status in ('pagada', 'activa')
            and rs.created_at >= (v_month_start::timestamp at time zone 'America/Bogota')
            and rs.created_at < ((v_today + 1)::timestamp at time zone 'America/Bogota')
          union all
          select
            vsi.product_name,
            vsi.quantity,
            vsi.line_total,
            vsi.quantity * coalesce(vsi.cost_price, p.cost_price, 0)
          from public.vendor_sale_items vsi
          join public.vendor_sales vs on vs.id = vsi.vendor_sale_id
          left join public.products p on p.id = vsi.product_id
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

revoke all on function public.erp_cogs_between(timestamptz, timestamptz) from public, anon;
revoke all on function public.erp_period_snapshot(date, date) from public, anon;
revoke all on function public.get_admin_dashboard() from public, anon;
grant execute on function public.erp_period_snapshot(date, date) to authenticated;
grant execute on function public.get_admin_dashboard() to authenticated;
