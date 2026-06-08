-- Inventario por vendedor (separado de tienda online) + cartera con abonos
-- npx supabase db query -f supabase/migrations/20260609120000_vendor_stock_wallet.sql --linked

do $$ begin
  create type public.vendor_ledger_type as enum ('asignacion', 'venta', 'abono', 'ajuste');
exception when duplicate_object then null;
end $$;

-- Cartera por vendedor
create table if not exists public.vendor_accounts (
  vendor_id uuid primary key references auth.users(id) on delete cascade,
  balance_owed numeric(12, 2) not null default 0 check (balance_owed >= 0),
  credit_limit numeric(12, 2) check (credit_limit is null or credit_limit >= 0),
  notes text,
  updated_at timestamptz not null default now()
);

-- Inventario asignado a cada vendedor (no es stock de la tienda online)
create table if not exists public.vendor_stock (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  quantity integer not null default 0 check (quantity >= 0),
  unit_cost numeric(12, 2) not null default 0 check (unit_cost >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists vendor_stock_vendor_product_variant
  on public.vendor_stock (vendor_id, product_id, coalesce(variant_id::text, ''));

create index if not exists idx_vendor_stock_vendor on public.vendor_stock(vendor_id);

-- Movimientos de cartera
create table if not exists public.vendor_ledger (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references auth.users(id) on delete cascade,
  entry_type public.vendor_ledger_type not null,
  amount numeric(12, 2) not null,
  balance_after numeric(12, 2) not null check (balance_after >= 0),
  reference_id uuid,
  description text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_vendor_ledger_vendor on public.vendor_ledger(vendor_id, created_at desc);

drop trigger if exists vendor_accounts_updated_at on public.vendor_accounts;
create trigger vendor_accounts_updated_at
  before update on public.vendor_accounts
  for each row execute function public.set_updated_at();

drop trigger if exists vendor_stock_updated_at on public.vendor_stock;
create trigger vendor_stock_updated_at
  before update on public.vendor_stock
  for each row execute function public.set_updated_at();

alter table public.vendor_accounts enable row level security;
alter table public.vendor_stock enable row level security;
alter table public.vendor_ledger enable row level security;

drop policy if exists "vendor_accounts_admin_select" on public.vendor_accounts;
drop policy if exists "vendor_accounts_vendor_select_own" on public.vendor_accounts;
drop policy if exists "vendor_stock_admin_select" on public.vendor_stock;
drop policy if exists "vendor_stock_vendor_select_own" on public.vendor_stock;
drop policy if exists "vendor_ledger_admin_select" on public.vendor_ledger;
drop policy if exists "vendor_ledger_vendor_select_own" on public.vendor_ledger;

create policy "vendor_accounts_admin_select"
  on public.vendor_accounts for select to authenticated
  using (public.is_admin());

create policy "vendor_accounts_vendor_select_own"
  on public.vendor_accounts for select to authenticated
  using (public.is_vendor() and vendor_id = auth.uid());

create policy "vendor_stock_admin_select"
  on public.vendor_stock for select to authenticated
  using (public.is_admin());

create policy "vendor_stock_vendor_select_own"
  on public.vendor_stock for select to authenticated
  using (public.is_vendor() and vendor_id = auth.uid());

create policy "vendor_ledger_admin_select"
  on public.vendor_ledger for select to authenticated
  using (public.is_admin());

create policy "vendor_ledger_vendor_select_own"
  on public.vendor_ledger for select to authenticated
  using (public.is_vendor() and vendor_id = auth.uid());

-- Asegurar cuenta de cartera al marcar vendedor
create or replace function public.ensure_vendor_account(p_vendor_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.vendor_accounts (vendor_id)
  values (p_vendor_id)
  on conflict (vendor_id) do nothing;
end;
$$;

-- Registrar movimiento en cartera
create or replace function public.add_vendor_ledger_entry(
  p_vendor_id uuid,
  p_entry_type public.vendor_ledger_type,
  p_amount numeric,
  p_reference_id uuid,
  p_description text
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance numeric(12, 2);
  v_new_balance numeric(12, 2);
begin
  perform public.ensure_vendor_account(p_vendor_id);

  select balance_owed into v_balance
  from public.vendor_accounts
  where vendor_id = p_vendor_id
  for update;

  v_new_balance := v_balance + p_amount;
  if v_new_balance < 0 then
    raise exception 'payment_exceeds_balance';
  end if;

  update public.vendor_accounts
  set balance_owed = v_new_balance
  where vendor_id = p_vendor_id;

  insert into public.vendor_ledger (
    vendor_id, entry_type, amount, balance_after, reference_id, description, created_by
  ) values (
    p_vendor_id, p_entry_type, p_amount, v_new_balance, p_reference_id, p_description, auth.uid()
  );

  return v_new_balance;
end;
$$;

-- Descontar stock del vendedor
create or replace function public.decrement_vendor_stock(
  p_vendor_id uuid,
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

  update public.vendor_stock
  set quantity = quantity - p_quantity
  where vendor_id = p_vendor_id
    and product_id = p_product_id
    and (
      (variant_id is null and p_variant_id is null)
      or variant_id = p_variant_id
    )
    and quantity >= p_quantity;

  if not found then
    raise exception 'insufficient_vendor_stock';
  end if;
end;
$$;

create or replace function public.restore_vendor_stock(
  p_vendor_id uuid,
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

  update public.vendor_stock
  set quantity = quantity + p_quantity
  where vendor_id = p_vendor_id
    and product_id = p_product_id
    and (
      (variant_id is null and p_variant_id is null)
      or variant_id = p_variant_id
    );

  if not found then
    insert into public.vendor_stock (vendor_id, product_id, variant_id, quantity, unit_cost)
    select p_vendor_id, p_product_id, p_variant_id, p_quantity,
      coalesce(p.vendor_price, p.price)
    from public.products p
    where p.id = p_product_id;
  end if;
end;
$$;

-- Admin asigna inventario a vendedor (genera deuda en cartera)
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

  select p.name, coalesce(p.vendor_price, p.price)
  into v_product_name, v_unit_cost
  from public.products p
  where p.id = p_product_id and p.is_active = true;

  if not found then
    raise exception 'product_not_found';
  end if;

  v_line_total := v_unit_cost * p_quantity;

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

-- Admin registra abono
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
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_amount';
  end if;

  perform public.add_vendor_ledger_entry(
    p_vendor_id,
    'abono',
    -p_amount,
    v_payment_id,
    coalesce(nullif(trim(p_notes), ''), 'Abono a cartera')
  );

  return v_payment_id;
end;
$$;

-- Actualizar límite de crédito
create or replace function public.update_vendor_credit_limit(
  p_vendor_id uuid,
  p_credit_limit numeric,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  perform public.ensure_vendor_account(p_vendor_id);

  update public.vendor_accounts
  set credit_limit = p_credit_limit,
      notes = coalesce(nullif(trim(p_notes), ''), notes)
  where vendor_id = p_vendor_id;
end;
$$;

-- Reemplazar apartado: descuenta inventario del vendedor, NO de la tienda online
create or replace function public.create_vendor_sale_apartado(
  p_sale_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_notes text,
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
  v_vendor_price numeric(12, 2);
  v_retail_price numeric(12, 2);
  v_product_name text;
  v_subtotal numeric(12, 2) := 0;
  v_line_total numeric(12, 2);
  v_vendor_id uuid := auth.uid();
begin
  if not public.is_vendor() then
    raise exception 'forbidden';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_sale';
  end if;

  insert into public.vendor_sales (
    id, vendor_id, status, customer_name, customer_phone, notes,
    subtotal, total, inventory_applied
  ) values (
    p_sale_id, v_vendor_id, 'apartado',
    nullif(trim(p_customer_name), ''),
    nullif(trim(p_customer_phone), ''),
    nullif(trim(p_notes), ''),
    0, 0, false
  );

  for item in select * from jsonb_array_elements(p_items) loop
    v_product_id := (item->>'product_id')::uuid;
    v_variant_id := nullif(item->>'variant_id', '')::uuid;
    v_qty := (item->>'quantity')::integer;

    if v_qty is null or v_qty <= 0 then
      raise exception 'invalid_quantity';
    end if;

    select
      p.name,
      p.price,
      coalesce(p.vendor_price, p.price)
    into v_product_name, v_retail_price, v_vendor_price
    from public.products p
    where p.id = v_product_id and p.is_active = true;

    if not found then
      raise exception 'product_not_found';
    end if;

    v_line_total := v_vendor_price * v_qty;
    v_subtotal := v_subtotal + v_line_total;

    insert into public.vendor_sale_items (
      vendor_sale_id, product_id, variant_id, size_label, color_label,
      product_name, unit_price, retail_price, quantity, line_total
    ) values (
      p_sale_id,
      v_product_id,
      v_variant_id,
      nullif(item->>'size_label', ''),
      nullif(item->>'color_label', ''),
      coalesce(nullif(item->>'product_name', ''), v_product_name),
      v_vendor_price,
      v_retail_price,
      v_qty,
      v_line_total
    );

    perform public.decrement_vendor_stock(v_vendor_id, v_product_id, v_variant_id, v_qty);
  end loop;

  update public.vendor_sales
  set subtotal = v_subtotal, total = v_subtotal, inventory_applied = true
  where id = p_sale_id;

  return p_sale_id;
end;
$$;

create or replace function public.cancel_vendor_sale(p_sale_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_status public.vendor_sale_status;
  v_vendor_id uuid;
  v_applied boolean;
begin
  select status, vendor_id, inventory_applied
  into v_status, v_vendor_id, v_applied
  from public.vendor_sales
  where id = p_sale_id
  for update;

  if not found then
    raise exception 'sale_not_found';
  end if;

  if v_status <> 'apartado' then
    raise exception 'invalid_status';
  end if;

  if not public.is_admin() and (not public.is_vendor() or v_vendor_id <> auth.uid()) then
    raise exception 'forbidden';
  end if;

  if v_applied then
    for r in
      select product_id, variant_id, quantity
      from public.vendor_sale_items
      where vendor_sale_id = p_sale_id
    loop
      perform public.restore_vendor_stock(
        v_vendor_id, r.product_id, r.variant_id, r.quantity
      );
    end loop;
  end if;

  update public.vendor_sales
  set status = 'cancelado', inventory_applied = false
  where id = p_sale_id;
end;
$$;

-- Lista vendedores para admin
create or replace function public.get_vendors_for_admin()
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  return coalesce((
    select json_agg(row order by row.full_name, row.email)
    from (
      select
        p.id as vendor_id,
        u.email,
        p.full_name,
        coalesce(va.balance_owed, 0) as balance_owed,
        va.credit_limit
      from public.profiles p
      join auth.users u on u.id = p.id
      left join public.vendor_accounts va on va.vendor_id = p.id
      where p.is_vendor = true
    ) row
  ), '[]'::json);
end;
$$;

-- Inventario asignado por vendedor
create or replace function public.get_vendor_stock_for_staff(p_vendor_id uuid default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendor_id uuid;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  if public.is_vendor() then
    v_vendor_id := auth.uid();
  elsif public.is_admin() then
    v_vendor_id := p_vendor_id;
    if v_vendor_id is null then
      raise exception 'vendor_required';
    end if;
  else
    raise exception 'forbidden';
  end if;

  return coalesce((
    select json_agg(row order by row.product_name, row.size_label, row.color_label)
    from (
      select
        vs.id,
        vs.vendor_id,
        vs.product_id,
        vs.variant_id,
        vs.quantity,
        vs.unit_cost,
        p.name as product_name,
        p.slug as product_slug,
        coalesce(pv.size_label, '') as size_label,
        coalesce(pv.color_label, '') as color_label,
        (
          select pi.url
          from public.product_images pi
          where pi.product_id = p.id
          order by pi.is_primary desc, pi.sort_order
          limit 1
        ) as image_url
      from public.vendor_stock vs
      join public.products p on p.id = vs.product_id
      left join public.product_variants pv on pv.id = vs.variant_id
      where vs.vendor_id = v_vendor_id
        and vs.quantity > 0
    ) row
  ), '[]'::json);
end;
$$;

-- Resumen cartera + movimientos
create or replace function public.get_vendor_wallet_for_staff(
  p_vendor_id uuid default null,
  p_limit integer default 100
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendor_id uuid;
  v_account json;
  v_ledger json;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  if public.is_vendor() then
    v_vendor_id := auth.uid();
  elsif public.is_admin() then
    v_vendor_id := p_vendor_id;
    if v_vendor_id is null then
      raise exception 'vendor_required';
    end if;
  else
    raise exception 'forbidden';
  end if;

  perform public.ensure_vendor_account(v_vendor_id);

  select json_build_object(
    'vendor_id', va.vendor_id,
    'balance_owed', va.balance_owed,
    'credit_limit', va.credit_limit,
    'notes', va.notes,
    'is_current', va.balance_owed <= 0,
    'vendor_name', coalesce(pr.full_name, u.email),
    'vendor_email', u.email
  )
  into v_account
  from public.vendor_accounts va
  join public.profiles pr on pr.id = va.vendor_id
  join auth.users u on u.id = va.vendor_id
  where va.vendor_id = v_vendor_id;

  select coalesce(json_agg(row order by row.created_at desc), '[]'::json)
  into v_ledger
  from (
    select
      vl.id,
      vl.entry_type,
      vl.amount,
      vl.balance_after,
      vl.description,
      vl.reference_id,
      vl.created_at
    from public.vendor_ledger vl
    where vl.vendor_id = v_vendor_id
    order by vl.created_at desc
    limit greatest(p_limit, 1)
  ) row;

  return json_build_object('account', v_account, 'ledger', v_ledger);
end;
$$;

grant execute on function public.assign_vendor_stock(uuid, uuid, uuid, integer, text) to authenticated;
grant execute on function public.record_vendor_payment(uuid, numeric, text) to authenticated;
grant execute on function public.update_vendor_credit_limit(uuid, numeric, text) to authenticated;
grant execute on function public.get_vendors_for_admin() to authenticated;
grant execute on function public.get_vendor_stock_for_staff(uuid) to authenticated;
grant execute on function public.get_vendor_wallet_for_staff(uuid, integer) to authenticated;
