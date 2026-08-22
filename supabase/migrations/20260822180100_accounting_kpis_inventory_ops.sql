-- =============================================================================
-- KPIs de contabilidad (ventas vs proveedores vs gastos vs ganancia)
-- + movimientos de inventario: entrada, ajuste, kardex
-- NO borra usuarios, productos, imágenes, colores ni tallas.
-- =============================================================================

alter table public.inventory_movements
  drop constraint if exists inventory_movements_from_vendor_chk;
alter table public.inventory_movements
  drop constraint if exists inventory_movements_to_vendor_chk;

alter table public.inventory_movements
  add constraint inventory_movements_from_vendor_chk check (
    (from_location = 'external' and from_vendor_id is null)
    or (from_location = 'store' and from_vendor_id is null)
    or (from_location = 'vendor' and from_vendor_id is not null)
  );

alter table public.inventory_movements
  add constraint inventory_movements_to_vendor_chk check (
    (to_location = 'external' and to_vendor_id is null)
    or (to_location = 'store' and to_vendor_id is null)
    or (to_location = 'vendor' and to_vendor_id is not null)
  );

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
  v_online numeric := 0;
  v_retail_cash numeric := 0;
  v_retail_credit numeric := 0;
  v_vendor_sales numeric := 0;
  v_customer_payments numeric := 0;
  v_vendor_payments numeric := 0;
  v_supplier_payments numeric := 0;
  v_operating_expenses numeric := 0;
  v_expenses_total numeric := 0;
  v_sales_total numeric := 0;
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

  select coalesce(sum(o.total), 0) into v_online
  from public.orders o
  where o.status in ('pagado', 'enviado', 'entregado')
    and o.created_at >= v_from and o.created_at < v_to;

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
  end if;

  select coalesce(sum(abs(cl.amount)), 0) into v_customer_payments
  from public.customer_ledger cl
  where cl.entry_type = 'abono' and cl.created_at >= v_from and cl.created_at < v_to;

  select coalesce(sum(abs(vl.amount)), 0) into v_vendor_payments
  from public.vendor_ledger vl
  where vl.entry_type = 'abono' and vl.created_at >= v_from and vl.created_at < v_to;

  select coalesce(sum(be.amount), 0) into v_supplier_payments
  from public.business_expenses be
  where be.expense_type in ('proveedor', 'inversion_mercancia')
    and be.expense_date >= v_from::date and be.expense_date <= v_to_date;

  select coalesce(sum(be.amount), 0) into v_operating_expenses
  from public.business_expenses be
  where be.expense_type not in ('proveedor', 'inversion_mercancia')
    and be.expense_date >= v_from::date and be.expense_date <= v_to_date;

  select coalesce(sum(be.amount), 0) into v_expenses_total
  from public.business_expenses be
  where be.expense_date >= v_from::date and be.expense_date <= v_to_date;

  v_sales_total := v_online + v_retail_cash + v_retail_credit + v_vendor_sales;

  return json_build_object(
    'from', v_from::date,
    'to', v_to_date,
    'summary', json_build_object(
      'online_sales', v_online,
      'retail_cash', v_retail_cash,
      'retail_credit', v_retail_credit,
      'vendor_sales_confirmed', v_vendor_sales,
      'sales_total', v_sales_total,
      'customer_payments', v_customer_payments,
      'vendor_payments', v_vendor_payments,
      'collections_total', v_customer_payments + v_vendor_payments,
      'supplier_payments', v_supplier_payments,
      'operating_expenses', v_operating_expenses,
      'merchandise_investment', coalesce((
        select sum(be.amount) from public.business_expenses be
        where be.expense_type = 'inversion_mercancia'
          and be.expense_date >= v_from::date and be.expense_date <= v_to_date
      ), 0),
      'expenses_total', v_expenses_total,
      'customer_debt', coalesce((select sum(balance_owed) from public.customer_accounts), 0),
      'vendor_debt', coalesce((select sum(balance_owed) from public.vendor_accounts), 0),
      'owed_to_me', coalesce((select sum(balance_owed) from public.customer_accounts), 0)
        + coalesce((select sum(balance_owed) from public.vendor_accounts), 0),
      'profit_after_costs', v_sales_total - v_supplier_payments - v_operating_expenses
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
            where o.status in ('pagado','enviado','entregado')
              and o.created_at >= v_from and o.created_at < v_to
          union all
          select rs.created_at, rs.total from public.retail_sales rs
            where rs.status in ('pagada', 'activa')
              and rs.created_at >= v_from and rs.created_at < v_to
          union all
          select vs.created_at, vs.total from public.vendor_sales vs
            where vs.status = 'confirmado'
              and vs.created_at >= v_from and vs.created_at < v_to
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

-- Entrada / ajuste de inventario (el saldo no se edita a mano)
create or replace function public.apply_inventory_entry(
  p_kind public.inventory_movement_kind,
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer,
  p_location public.inventory_location default 'store',
  p_vendor_id uuid default null,
  p_unit_cost numeric default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := gen_random_uuid();
  v_name text;
  v_size text := '';
  v_color text := '';
  v_inbound boolean;
  v_from public.inventory_location;
  v_to public.inventory_location;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'invalid_quantity';
  end if;

  if p_kind not in (
    'entrada_inicial', 'compra', 'ajuste_positivo',
    'ajuste_negativo', 'perdida', 'dano', 'obsequio', 'consumo_interno'
  ) then
    raise exception 'invalid_movement_kind';
  end if;

  v_inbound := p_kind in ('entrada_inicial', 'compra', 'ajuste_positivo');

  if p_location = 'vendor' then
    if p_vendor_id is null then
      raise exception 'to_vendor_required';
    end if;
    if not exists (select 1 from public.profiles where id = p_vendor_id and is_vendor) then
      raise exception 'not_a_vendor';
    end if;
  elsif p_location <> 'store' then
    raise exception 'invalid_location';
  end if;

  select name into v_name from public.products where id = p_product_id;
  if not found then
    raise exception 'product_not_found';
  end if;

  if p_variant_id is not null then
    select coalesce(size_label, ''), coalesce(color_label, '')
    into v_size, v_color
    from public.product_variants
    where id = p_variant_id and product_id = p_product_id;
    if not found then
      raise exception 'variant_not_found';
    end if;
  end if;

  if v_inbound then
    v_from := 'external';
    v_to := p_location;
    if p_location = 'store' then
      perform public.restore_stock_for_line(p_product_id, p_variant_id, p_quantity);
    else
      perform public.restore_vendor_stock(p_vendor_id, p_product_id, p_variant_id, p_quantity);
    end if;
  else
    v_from := p_location;
    v_to := 'external';
    if p_location = 'store' then
      perform public.decrement_stock_for_line(p_product_id, p_variant_id, p_quantity);
    else
      perform public.decrement_vendor_stock(p_vendor_id, p_product_id, p_variant_id, p_quantity);
    end if;
  end if;

  insert into public.inventory_movements (
    id, product_id, variant_id, quantity,
    from_location, from_vendor_id, to_location, to_vendor_id,
    product_name, size_label, color_label, notes, created_by,
    movement_kind, unit_cost
  ) values (
    v_id, p_product_id, p_variant_id, p_quantity,
    v_from,
    case when v_from = 'vendor' then p_vendor_id else null end,
    v_to,
    case when v_to = 'vendor' then p_vendor_id else null end,
    v_name, v_size, v_color, nullif(trim(p_notes), ''), auth.uid(),
    p_kind, p_unit_cost
  );

  return v_id;
end;
$$;

create or replace function public.get_inventory_kardex(
  p_product_id uuid,
  p_variant_id uuid default null,
  p_limit integer default 200
)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  return coalesce((
    select json_agg(row order by row.created_at, row.id)
    from (
      select
        im.id,
        im.created_at,
        im.movement_kind,
        im.quantity,
        im.from_location,
        im.to_location,
        im.from_vendor_id,
        im.to_vendor_id,
        im.product_name,
        im.size_label,
        im.color_label,
        im.unit_cost,
        im.notes,
        coalesce(creator.full_name, u.email) as created_by_name,
        case
          when im.to_location = 'store' and im.from_location = 'external' then im.quantity
          when im.from_location = 'store' and im.to_location = 'external' then -im.quantity
          when im.from_location = 'store' then -im.quantity
          when im.to_location = 'store' then im.quantity
          else 0
        end as store_delta
      from public.inventory_movements im
      left join public.profiles creator on creator.id = im.created_by
      left join auth.users u on u.id = im.created_by
      where im.product_id = p_product_id
        and (
          p_variant_id is null
          or im.variant_id is not distinct from p_variant_id
        )
        and (
          public.is_admin()
          or im.from_vendor_id = auth.uid()
          or im.to_vendor_id = auth.uid()
        )
      order by im.created_at, im.id
      limit greatest(p_limit, 1)
    ) row
  ), '[]'::json);
end;
$$;

create or replace function public.list_inventory_movements(
  p_limit integer default 50,
  p_vendor_id uuid default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendor_filter uuid;
begin
  if public.is_admin() then
    v_vendor_filter := p_vendor_id;
  elsif public.is_vendor() then
    v_vendor_filter := auth.uid();
  else
    raise exception 'forbidden';
  end if;

  return coalesce((
    select json_agg(row order by row.created_at desc)
    from (
      select
        im.id,
        im.product_id,
        im.variant_id,
        im.quantity,
        im.from_location,
        im.from_vendor_id,
        im.to_location,
        im.to_vendor_id,
        im.product_name,
        im.size_label,
        im.color_label,
        im.notes,
        im.created_at,
        im.movement_kind,
        im.unit_cost,
        coalesce(creator.full_name, creator_u.email) as created_by_name,
        coalesce(from_p.full_name, from_u.email) as from_vendor_name,
        coalesce(to_p.full_name, to_u.email) as to_vendor_name
      from public.inventory_movements im
      left join public.profiles creator on creator.id = im.created_by
      left join auth.users creator_u on creator_u.id = im.created_by
      left join public.profiles from_p on from_p.id = im.from_vendor_id
      left join auth.users from_u on from_u.id = im.from_vendor_id
      left join public.profiles to_p on to_p.id = im.to_vendor_id
      left join auth.users to_u on to_u.id = im.to_vendor_id
      where (
        v_vendor_filter is null
        or im.from_vendor_id = v_vendor_filter
        or im.to_vendor_id = v_vendor_filter
      )
      order by im.created_at desc
      limit greatest(p_limit, 1)
    ) row
  ), '[]'::json);
end;
$$;

grant execute on function public.get_accounting_report(date, date, text) to authenticated;
grant execute on function public.apply_inventory_entry(
  public.inventory_movement_kind, uuid, uuid, integer,
  public.inventory_location, uuid, numeric, text
) to authenticated;
grant execute on function public.get_inventory_kardex(uuid, uuid, integer) to authenticated;
grant execute on function public.list_inventory_movements(integer, uuid) to authenticated;
