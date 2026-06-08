-- Cierres semanales (domingo) y mensuales con arrastre de cartera

do $$ begin
  create type public.closure_type as enum ('weekly', 'monthly');
exception when duplicate_object then null;
end $$;

create table if not exists public.accounting_period_closures (
  id uuid primary key default gen_random_uuid(),
  closure_type public.closure_type not null,
  period_start date not null,
  period_end date not null,
  period_label text not null,
  snapshot jsonb not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (closure_type, period_end)
);

create index if not exists idx_period_closures_type_date
  on public.accounting_period_closures(closure_type, period_end desc);

alter table public.accounting_period_closures enable row level security;

drop policy if exists "period_closures_admin_all" on public.accounting_period_closures;
create policy "period_closures_admin_all"
  on public.accounting_period_closures for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Semana lun–dom; p_period_end debe ser domingo
create or replace function public.resolve_closure_period(
  p_type public.closure_type,
  p_period_end date default null
)
returns table(period_start date, period_end date, period_label text)
language plpgsql
immutable
as $$
declare
  v_end date;
  v_start date;
  v_label text;
begin
  v_end := coalesce(p_period_end, current_date);

  if p_type = 'weekly' then
    if extract(dow from v_end) <> 0 then
      raise exception 'weekly_closure_requires_sunday';
    end if;
    v_start := v_end - 6;
    v_label := 'Semana ' || to_char(v_start, 'DD/MM/YYYY') || ' – ' || to_char(v_end, 'DD/MM/YYYY');
  else
    v_start := date_trunc('month', v_end::timestamptz)::date;
    v_end := (date_trunc('month', v_end::timestamptz) + interval '1 month' - interval '1 day')::date;
    v_label := 'Mes ' || to_char(v_start, 'TMMonth YYYY');
  end if;

  period_start := v_start;
  period_end := v_end;
  period_label := v_label;
  return next;
end;
$$;

create or replace function public.build_period_closure_snapshot(
  p_type public.closure_type,
  p_period_start date,
  p_period_end date,
  p_period_label text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev jsonb;
  v_prev_id uuid;
  v_opening_customer numeric(12, 2) := 0;
  v_opening_vendor numeric(12, 2) := 0;
  v_closing_customer numeric(12, 2);
  v_closing_vendor numeric(12, 2);
  v_online numeric(12, 2);
  v_retail_cash numeric(12, 2);
  v_customer_pay numeric(12, 2);
  v_vendor_pay numeric(12, 2);
  v_expenses numeric(12, 2);
  v_credit_new numeric(12, 2);
  v_income numeric(12, 2);
begin
  select c.id, c.snapshot
  into v_prev_id, v_prev
  from public.accounting_period_closures c
  where c.closure_type = p_type
    and c.period_end < p_period_start
  order by c.period_end desc
  limit 1;

  if v_prev is not null then
    v_opening_customer := coalesce((v_prev->'closing_balances'->>'customer_debt')::numeric, 0);
    v_opening_vendor := coalesce((v_prev->'closing_balances'->>'vendor_debt')::numeric, 0);
  else
    select coalesce(sum(ca.balance_owed), 0) into v_opening_customer
    from public.customer_accounts ca
    where exists (
      select 1 from public.customer_ledger cl
      where cl.customer_id = ca.customer_id and cl.created_at < p_period_start::timestamptz
    );
    select coalesce(sum(va.balance_owed), 0) into v_opening_vendor
    from public.vendor_accounts va
    where exists (
      select 1 from public.vendor_ledger vl
      where vl.vendor_id = va.vendor_id and vl.created_at < p_period_start::timestamptz
    );
  end if;

  select coalesce(sum(o.total), 0) into v_online
  from public.orders o
  where o.status in ('pagado', 'enviado', 'entregado')
    and o.created_at >= p_period_start::timestamptz
    and o.created_at < (p_period_end + 1)::timestamptz;

  select coalesce(sum(rs.total), 0) into v_retail_cash
  from public.retail_sales rs
  where rs.payment_mode = 'contado' and rs.status = 'pagada'
    and rs.created_at >= p_period_start::timestamptz
    and rs.created_at < (p_period_end + 1)::timestamptz;

  select coalesce(sum(abs(cl.amount)), 0) into v_customer_pay
  from public.customer_ledger cl
  where cl.entry_type = 'abono'
    and cl.created_at >= p_period_start::timestamptz
    and cl.created_at < (p_period_end + 1)::timestamptz;

  select coalesce(sum(abs(vl.amount)), 0) into v_vendor_pay
  from public.vendor_ledger vl
  where vl.entry_type = 'abono'
    and vl.created_at >= p_period_start::timestamptz
    and vl.created_at < (p_period_end + 1)::timestamptz;

  select coalesce(sum(be.amount), 0) into v_expenses
  from public.business_expenses be
  where be.expense_date >= p_period_start and be.expense_date <= p_period_end;

  select coalesce(sum(rs.total - rs.amount_paid), 0) into v_credit_new
  from public.retail_sales rs
  where rs.payment_mode = 'credito'
    and rs.created_at >= p_period_start::timestamptz
    and rs.created_at < (p_period_end + 1)::timestamptz;

  select coalesce(sum(ca.balance_owed), 0) into v_closing_customer from public.customer_accounts ca;
  select coalesce(sum(va.balance_owed), 0) into v_closing_vendor from public.vendor_accounts va;

  v_income := v_online + v_retail_cash + v_customer_pay + v_vendor_pay;

  return jsonb_build_object(
    'period', jsonb_build_object(
      'type', p_type::text,
      'start', p_period_start,
      'end', p_period_end,
      'label', p_period_label
    ),
    'carryover', jsonb_build_object(
      'has_previous_closure', v_prev_id is not null,
      'previous_closure_id', v_prev_id,
      'customer_debt_opening', v_opening_customer,
      'vendor_debt_opening', v_opening_vendor,
      'note', 'Deudas y pendientes al inicio del período (arrastre del cierre anterior)'
    ),
    'period_activity', jsonb_build_object(
      'online_sales', v_online,
      'retail_cash', v_retail_cash,
      'customer_payments', v_customer_pay,
      'vendor_payments', v_vendor_pay,
      'expenses_total', v_expenses,
      'new_customer_credit', v_credit_new,
      'income_total', v_income,
      'net_result', v_income - v_expenses
    ),
    'closing_balances', jsonb_build_object(
      'customer_debt', v_closing_customer,
      'vendor_debt', v_closing_vendor
    ),
    'vendor_performance', coalesce((
      select jsonb_agg(v order by (v->>'total_confirmed')::numeric desc nulls last)
      from (
        select jsonb_build_object(
          'vendor_id', vs.vendor_id,
          'vendor_name', coalesce(pr.full_name, u.email, 'Vendedor'),
          'sales_confirmed', count(*) filter (where vs.status = 'confirmado'),
          'sales_apartado', count(*) filter (where vs.status = 'apartado'),
          'total_confirmed', coalesce(sum(vs.total) filter (where vs.status = 'confirmado'), 0),
          'total_apartado', coalesce(sum(vs.total) filter (where vs.status = 'apartado'), 0)
        ) as v
        from public.vendor_sales vs
        left join public.profiles pr on pr.id = vs.vendor_id
        left join auth.users u on u.id = vs.vendor_id
        where vs.created_at >= p_period_start::timestamptz
          and vs.created_at < (p_period_end + 1)::timestamptz
        group by vs.vendor_id, pr.full_name, u.email
      ) t
    ), '[]'::jsonb),
    'pending_at_period_end', jsonb_build_object(
      'customer_credits', coalesce((
        select jsonb_agg(row order by row.pending desc)
        from (
          select
            sc.name as customer_name,
            rs.total - rs.amount_paid as pending,
            rs.created_at::date as sale_date
          from public.retail_sales rs
          join public.store_customers sc on sc.id = rs.customer_id
          where rs.payment_mode = 'credito' and rs.status = 'activa'
            and rs.total > rs.amount_paid
        ) row
      ), '[]'::jsonb),
      'vendor_apartados', coalesce((
        select jsonb_agg(row order by row.total desc)
        from (
          select
            coalesce(pr.full_name, u.email, 'Vendedor') as vendor_name,
            vs.total,
            vs.created_at::date as sale_date
          from public.vendor_sales vs
          left join public.profiles pr on pr.id = vs.vendor_id
          left join auth.users u on u.id = vs.vendor_id
          where vs.status = 'apartado'
        ) row
      ), '[]'::jsonb),
      'carryover_customer_debt', v_closing_customer,
      'carryover_vendor_debt', v_closing_vendor,
      'note', 'Pendientes al cierre: pasan al siguiente período como cartera arrastrada'
    ),
    'expenses_by_type', coalesce((
      select jsonb_agg(jsonb_build_object('expense_type', t.expense_type, 'total', t.total))
      from (
        select be.expense_type, sum(be.amount) as total
        from public.business_expenses be
        where be.expense_date >= p_period_start and be.expense_date <= p_period_end
        group by be.expense_type
      ) t
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.create_period_closure(
  p_type public.closure_type,
  p_period_end date default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start date;
  v_end date;
  v_label text;
  v_snapshot jsonb;
  v_id uuid;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;

  select period_start, period_end, period_label
  into v_start, v_end, v_label
  from public.resolve_closure_period(p_type, p_period_end);

  if exists (
    select 1 from public.accounting_period_closures
    where closure_type = p_type and period_end = v_end
  ) then
    raise exception 'closure_already_exists';
  end if;

  v_snapshot := public.build_period_closure_snapshot(p_type, v_start, v_end, v_label);

  insert into public.accounting_period_closures (
    closure_type, period_start, period_end, period_label, snapshot, created_by
  ) values (
    p_type, v_start, v_end, v_label, v_snapshot, auth.uid()
  )
  returning id into v_id;

  return json_build_object(
    'id', v_id,
    'closure_type', p_type,
    'period_start', v_start,
    'period_end', v_end,
    'period_label', v_label,
    'snapshot', v_snapshot
  );
end;
$$;

create or replace function public.list_period_closures(
  p_type public.closure_type default null,
  p_limit integer default 24
)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;

  return coalesce((
    select json_agg(row order by row.period_end desc)
    from (
      select
        c.id,
        c.closure_type,
        c.period_start,
        c.period_end,
        c.period_label,
        c.created_at,
        (c.snapshot->'period_activity'->>'income_total')::numeric as income_total,
        (c.snapshot->'period_activity'->>'expenses_total')::numeric as expenses_total,
        (c.snapshot->'period_activity'->>'net_result')::numeric as net_result,
        (c.snapshot->'closing_balances'->>'customer_debt')::numeric as customer_debt,
        (c.snapshot->'closing_balances'->>'vendor_debt')::numeric as vendor_debt
      from public.accounting_period_closures c
      where p_type is null or c.closure_type = p_type
      order by c.period_end desc
      limit greatest(p_limit, 1)
    ) row
  ), '[]'::json);
end;
$$;

create or replace function public.get_period_closure(p_closure_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.accounting_period_closures%rowtype;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;

  select * into v_row from public.accounting_period_closures where id = p_closure_id;
  if not found then raise exception 'closure_not_found'; end if;

  return json_build_object(
    'id', v_row.id,
    'closure_type', v_row.closure_type,
    'period_start', v_row.period_start,
    'period_end', v_row.period_end,
    'period_label', v_row.period_label,
    'created_at', v_row.created_at,
    'snapshot', v_row.snapshot
  );
end;
$$;

create or replace function public.preview_period_closure(
  p_type public.closure_type,
  p_period_end date default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start date;
  v_end date;
  v_label text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;

  select period_start, period_end, period_label
  into v_start, v_end, v_label
  from public.resolve_closure_period(p_type, p_period_end);

  return json_build_object(
    'period_start', v_start,
    'period_end', v_end,
    'period_label', v_label,
    'already_closed', exists (
      select 1 from public.accounting_period_closures
      where closure_type = p_type and period_end = v_end
    ),
    'snapshot', public.build_period_closure_snapshot(p_type, v_start, v_end, v_label)
  );
end;
$$;

grant execute on function public.create_period_closure(public.closure_type, date) to authenticated;
grant execute on function public.list_period_closures(public.closure_type, integer) to authenticated;
grant execute on function public.get_period_closure(uuid) to authenticated;
grant execute on function public.preview_period_closure(public.closure_type, date) to authenticated;
