-- Clientes a crédito, ventas físicas admin, gastos y reporte contable

do $$ begin
  create type public.customer_ledger_type as enum ('credito', 'venta_contado', 'abono', 'ajuste');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.retail_payment_mode as enum ('contado', 'credito');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.retail_sale_status as enum ('activa', 'pagada', 'cancelada');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.expense_type as enum ('proveedor', 'envio_entrada', 'envio_pedido', 'otro');
exception when duplicate_object then null;
end $$;

-- Clientes de tienda física (crédito)
create table if not exists public.store_customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  email text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.customer_accounts (
  customer_id uuid primary key references public.store_customers(id) on delete cascade,
  balance_owed numeric(12, 2) not null default 0 check (balance_owed >= 0),
  credit_limit numeric(12, 2) check (credit_limit is null or credit_limit >= 0),
  notes text,
  updated_at timestamptz not null default now()
);

create table if not exists public.customer_ledger (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.store_customers(id) on delete cascade,
  entry_type public.customer_ledger_type not null,
  amount numeric(12, 2) not null,
  balance_after numeric(12, 2) not null check (balance_after >= 0),
  reference_id uuid,
  description text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Ventas físicas registradas por admin (inventario tienda online)
create table if not exists public.retail_sales (
  id uuid primary key default gen_random_uuid(),
  sold_by uuid not null references auth.users(id) on delete restrict,
  customer_id uuid references public.store_customers(id) on delete set null,
  customer_name text,
  customer_phone text,
  payment_mode public.retail_payment_mode not null default 'contado',
  status public.retail_sale_status not null default 'activa',
  subtotal numeric(12, 2) not null default 0,
  total numeric(12, 2) not null default 0,
  amount_paid numeric(12, 2) not null default 0,
  notes text,
  inventory_applied boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.retail_sale_items (
  id uuid primary key default gen_random_uuid(),
  retail_sale_id uuid not null references public.retail_sales(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  size_label text,
  color_label text,
  product_name text not null,
  unit_price numeric(12, 2) not null,
  quantity integer not null check (quantity > 0),
  line_total numeric(12, 2) not null
);

-- Gastos del negocio
create table if not exists public.business_expenses (
  id uuid primary key default gen_random_uuid(),
  expense_type public.expense_type not null default 'otro',
  amount numeric(12, 2) not null check (amount > 0),
  description text not null,
  expense_date date not null default current_date,
  supplier_id uuid references public.suppliers(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_store_customers_active on public.store_customers(is_active);
create index if not exists idx_customer_ledger_customer on public.customer_ledger(customer_id, created_at desc);
create index if not exists idx_retail_sales_created on public.retail_sales(created_at desc);
create index if not exists idx_business_expenses_date on public.business_expenses(expense_date desc);

drop trigger if exists store_customers_updated_at on public.store_customers;
create trigger store_customers_updated_at
  before update on public.store_customers
  for each row execute function public.set_updated_at();

drop trigger if exists retail_sales_updated_at on public.retail_sales;
create trigger retail_sales_updated_at
  before update on public.retail_sales
  for each row execute function public.set_updated_at();

alter table public.store_customers enable row level security;
alter table public.customer_accounts enable row level security;
alter table public.customer_ledger enable row level security;
alter table public.retail_sales enable row level security;
alter table public.retail_sale_items enable row level security;
alter table public.business_expenses enable row level security;

drop policy if exists "store_customers_admin_all" on public.store_customers;
drop policy if exists "customer_accounts_admin_all" on public.customer_accounts;
drop policy if exists "customer_ledger_admin_all" on public.customer_ledger;
drop policy if exists "retail_sales_admin_all" on public.retail_sales;
drop policy if exists "retail_sale_items_admin_all" on public.retail_sale_items;
drop policy if exists "business_expenses_admin_all" on public.business_expenses;

create policy "store_customers_admin_all" on public.store_customers for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "customer_accounts_admin_all" on public.customer_accounts for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "customer_ledger_admin_all" on public.customer_ledger for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "retail_sales_admin_all" on public.retail_sales for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "retail_sale_items_admin_all" on public.retail_sale_items for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "business_expenses_admin_all" on public.business_expenses for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.ensure_customer_account(p_customer_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.customer_accounts (customer_id) values (p_customer_id)
  on conflict (customer_id) do nothing;
end;
$$;

create or replace function public.add_customer_ledger_entry(
  p_customer_id uuid,
  p_entry_type public.customer_ledger_type,
  p_amount numeric,
  p_reference_id uuid,
  p_description text
)
returns numeric language plpgsql security definer set search_path = public as $$
declare
  v_balance numeric(12, 2);
  v_new_balance numeric(12, 2);
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  perform public.ensure_customer_account(p_customer_id);
  select balance_owed into v_balance from public.customer_accounts where customer_id = p_customer_id for update;
  v_new_balance := v_balance + p_amount;
  if v_new_balance < 0 then raise exception 'payment_exceeds_balance'; end if;
  update public.customer_accounts set balance_owed = v_new_balance where customer_id = p_customer_id;
  insert into public.customer_ledger (customer_id, entry_type, amount, balance_after, reference_id, description, created_by)
  values (p_customer_id, p_entry_type, p_amount, v_new_balance, p_reference_id, p_description, auth.uid());
  return v_new_balance;
end;
$$;

create or replace function public.upsert_store_customer(
  p_customer_id uuid,
  p_name text,
  p_phone text,
  p_email text,
  p_notes text
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_customer_id is not null then
    update public.store_customers
    set name = trim(p_name), phone = nullif(trim(p_phone), ''), email = nullif(trim(p_email), ''),
        notes = nullif(trim(p_notes), ''), is_active = true
    where id = p_customer_id;
    return p_customer_id;
  end if;
  insert into public.store_customers (name, phone, email, notes)
  values (trim(p_name), nullif(trim(p_phone), ''), nullif(trim(p_email), ''), nullif(trim(p_notes), ''))
  returning id into v_id;
  perform public.ensure_customer_account(v_id);
  return v_id;
end;
$$;

create or replace function public.create_retail_sale(
  p_sale_id uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_payment_mode public.retail_payment_mode,
  p_notes text,
  p_items jsonb
)
returns uuid language plpgsql security definer set search_path = public as $$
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
  v_amount_paid numeric(12, 2) := 0;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'empty_sale'; end if;

  if v_customer_id is null and coalesce(trim(p_customer_name), '') = '' then
    raise exception 'customer_required';
  end if;

  if v_customer_id is null then
    v_customer_id := public.upsert_store_customer(null, p_customer_name, p_customer_phone, null, null);
  end if;

  insert into public.retail_sales (
    id, sold_by, customer_id, customer_name, customer_phone, payment_mode, status,
    subtotal, total, amount_paid, notes, inventory_applied
  ) values (
    p_sale_id, auth.uid(), v_customer_id,
    nullif(trim(p_customer_name), ''), nullif(trim(p_customer_phone), ''),
    p_payment_mode, 'activa', 0, 0, 0, nullif(trim(p_notes), ''), false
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

    perform public.decrement_stock_for_line(v_product_id, v_variant_id, v_qty);
  end loop;

  v_subtotal := public.round_cop_up(v_subtotal);

  if p_payment_mode = 'contado' then
    v_amount_paid := v_subtotal;
    v_status := 'pagada';
    perform public.add_customer_ledger_entry(
      v_customer_id, 'venta_contado', 0, p_sale_id,
      'Venta de contado — ' || coalesce(nullif(trim(p_customer_name), ''), 'Cliente')
    );
  else
    perform public.add_customer_ledger_entry(
      v_customer_id, 'credito', v_subtotal, p_sale_id,
      'Crédito por venta física — ' || coalesce(nullif(trim(p_customer_name), ''), 'Cliente')
    );
  end if;

  update public.retail_sales
  set subtotal = v_subtotal, total = v_subtotal, amount_paid = v_amount_paid,
      status = v_status, inventory_applied = true,
      customer_id = v_customer_id
  where id = p_sale_id;

  return p_sale_id;
end;
$$;

create or replace function public.record_customer_payment(
  p_customer_id uuid,
  p_amount numeric,
  p_notes text default null,
  p_retail_sale_id uuid default null
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_payment_id uuid := gen_random_uuid();
  v_amount numeric(12, 2);
  v_balance numeric(12, 2);
  v_sale_total numeric(12, 2);
  v_sale_paid numeric(12, 2);
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  v_amount := public.round_cop_up(p_amount);
  if v_amount <= 0 then raise exception 'invalid_amount'; end if;

  v_balance := public.add_customer_ledger_entry(
    p_customer_id, 'abono', -v_amount, v_payment_id,
    coalesce(nullif(trim(p_notes), ''), 'Abono cliente')
  );

  if p_retail_sale_id is not null then
    select total, amount_paid into v_sale_total, v_sale_paid
    from public.retail_sales where id = p_retail_sale_id for update;

    v_sale_paid := public.round_cop_up(v_sale_paid + v_amount);
    update public.retail_sales
    set amount_paid = v_sale_paid,
        status = case when v_sale_paid >= v_sale_total then 'pagada'::public.retail_sale_status else status end
    where id = p_retail_sale_id;
  end if;

  return v_payment_id;
end;
$$;

create or replace function public.create_business_expense(
  p_expense_type public.expense_type,
  p_amount numeric,
  p_description text,
  p_expense_date date,
  p_supplier_id uuid default null,
  p_order_id uuid default null
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := gen_random_uuid();
  v_amount numeric(12, 2);
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  v_amount := public.round_cop_up(p_amount);
  if v_amount <= 0 then raise exception 'invalid_amount'; end if;

  insert into public.business_expenses (
    id, expense_type, amount, description, expense_date, supplier_id, order_id, created_by
  ) values (
    v_id, p_expense_type, v_amount, trim(p_description), coalesce(p_expense_date, current_date),
    p_supplier_id, p_order_id, auth.uid()
  );
  return v_id;
end;
$$;

create or replace function public.get_store_customers_admin()
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return coalesce((
    select json_agg(row order by row.name)
    from (
      select sc.id, sc.name, sc.phone, sc.email, sc.notes, sc.is_active, sc.created_at,
        coalesce(ca.balance_owed, 0) as balance_owed, ca.credit_limit
      from public.store_customers sc
      left join public.customer_accounts ca on ca.customer_id = sc.id
      where sc.is_active = true
    ) row
  ), '[]'::json);
end;
$$;

create or replace function public.get_retail_sales_admin()
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return coalesce((
    select json_agg(row order by row.created_at desc)
    from (
      select rs.*, sc.name as customer_full_name,
        coalesce((
          select json_agg(json_build_object(
            'id', rsi.id, 'product_name', rsi.product_name, 'quantity', rsi.quantity,
            'unit_price', rsi.unit_price, 'line_total', rsi.line_total
          ) order by rsi.product_name)
          from public.retail_sale_items rsi where rsi.retail_sale_id = rs.id
        ), '[]'::json) as items
      from public.retail_sales rs
      left join public.store_customers sc on sc.id = rs.customer_id
    ) row
  ), '[]'::json);
end;
$$;

create or replace function public.get_accounting_report(
  p_from date default null,
  p_to date default null,
  p_group_by text default 'day'
)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_from timestamptz;
  v_to timestamptz;
  v_trunc text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;

  v_from := coalesce(p_from, current_date - interval '30 days')::timestamptz;
  v_to := (coalesce(p_to, current_date) + interval '1 day')::timestamptz;
  v_trunc := case p_group_by
    when 'week' then 'week'
    when 'month' then 'month'
    else 'day'
  end;

  return json_build_object(
    'from', v_from::date,
    'to', coalesce(p_to, current_date),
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
      'expenses_total', coalesce((
        select sum(be.amount) from public.business_expenses be
        where be.expense_date >= v_from::date and be.expense_date <= coalesce(p_to, current_date)
      ), 0),
      'customer_debt', coalesce((select sum(balance_owed) from public.customer_accounts), 0),
      'vendor_debt', coalesce((select sum(balance_owed) from public.vendor_accounts), 0)
    ),
    'expenses_by_type', coalesce((
      select json_agg(row) from (
        select be.expense_type, sum(be.amount) as total
        from public.business_expenses be
        where be.expense_date >= v_from::date and be.expense_date <= coalesce(p_to, current_date)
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
        where be.expense_date >= v_from::date and be.expense_date <= coalesce(p_to, current_date)
        group by date_trunc(v_trunc, be.expense_date::timestamptz)
      ) row
    ), '[]'::json),
    'recent_expenses', coalesce((
      select json_agg(row order by row.expense_date desc) from (
        select be.*, s.name as supplier_name
        from public.business_expenses be
        left join public.suppliers s on s.id = be.supplier_id
        where be.expense_date >= v_from::date and be.expense_date <= coalesce(p_to, current_date)
        order by be.expense_date desc limit 50
      ) row
    ), '[]'::json)
  );
end;
$$;

grant execute on function public.upsert_store_customer(uuid, text, text, text, text) to authenticated;
grant execute on function public.create_retail_sale(uuid, uuid, text, text, public.retail_payment_mode, text, jsonb) to authenticated;
grant execute on function public.record_customer_payment(uuid, numeric, text, uuid) to authenticated;
grant execute on function public.create_business_expense(public.expense_type, numeric, text, date, uuid, uuid) to authenticated;
grant execute on function public.get_store_customers_admin() to authenticated;
grant execute on function public.get_retail_sales_admin() to authenticated;
grant execute on function public.get_accounting_report(date, date, text) to authenticated;
