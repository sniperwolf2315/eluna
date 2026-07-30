-- Fix dual-role staff (admin + vendor): prefer explicit p_vendor_id when admin
-- selects another seller. Previously is_vendor() won first and ignored p_vendor_id.

create or replace function public.resolve_staff_vendor_id(p_vendor_id uuid default null)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  -- Admin inspecting a specific vendor (also covers dual-role admin+vendor).
  if public.is_admin() and p_vendor_id is not null then
    return p_vendor_id;
  end if;

  if public.is_vendor() then
    return auth.uid();
  end if;

  if public.is_admin() then
    raise exception 'vendor_required';
  end if;

  raise exception 'forbidden';
end;
$$;

create or replace function public.get_vendor_stock_for_staff(p_vendor_id uuid default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendor_id uuid;
begin
  v_vendor_id := public.resolve_staff_vendor_id(p_vendor_id);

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
  v_vendor_id := public.resolve_staff_vendor_id(p_vendor_id);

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

create or replace function public.get_vendor_catalog_inventory(p_vendor_id uuid default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendor_id uuid;
begin
  v_vendor_id := public.resolve_staff_vendor_id(p_vendor_id);

  return coalesce((
    select json_agg(row order by row.product_name, row.size_label, row.color_label)
    from (
      select
        p.id as product_id,
        pv.id as variant_id,
        coalesce(pv.size_label, '') as size_label,
        coalesce(pv.color_label, '') as color_label,
        p.name as product_name,
        p.slug as product_slug,
        coalesce(p.vendor_price, p.price) as unit_cost,
        pv.stock as store_quantity,
        coalesce(vs.quantity, 0) as vendor_quantity,
        coalesce(pend.pending_quantity, 0) as pending_delivery_quantity,
        (
          select pi.url
          from public.product_images pi
          where pi.product_id = p.id
          order by pi.is_primary desc, pi.sort_order
          limit 1
        ) as image_url
      from public.products p
      join public.product_variants pv on pv.product_id = p.id
      left join public.vendor_stock vs
        on vs.vendor_id = v_vendor_id
        and vs.product_id = p.id
        and vs.variant_id = pv.id
      left join lateral (
        select sum(vpd.quantity) as pending_quantity
        from public.vendor_physical_deliveries vpd
        where vpd.vendor_id = v_vendor_id
          and vpd.product_id = p.id
          and vpd.variant_id = pv.id
          and vpd.status = 'pendiente'
      ) pend on true
      where p.is_active = true
        and (
          pv.stock > 0
          or coalesce(vs.quantity, 0) > 0
          or coalesce(pend.pending_quantity, 0) > 0
        )

      union all

      select
        p.id as product_id,
        null::uuid as variant_id,
        '' as size_label,
        '' as color_label,
        p.name as product_name,
        p.slug as product_slug,
        coalesce(p.vendor_price, p.price) as unit_cost,
        p.stock as store_quantity,
        coalesce(vs.quantity, 0) as vendor_quantity,
        coalesce(pend.pending_quantity, 0) as pending_delivery_quantity,
        (
          select pi.url
          from public.product_images pi
          where pi.product_id = p.id
          order by pi.is_primary desc, pi.sort_order
          limit 1
        ) as image_url
      from public.products p
      left join public.vendor_stock vs
        on vs.vendor_id = v_vendor_id
        and vs.product_id = p.id
        and vs.variant_id is null
      left join lateral (
        select sum(vpd.quantity) as pending_quantity
        from public.vendor_physical_deliveries vpd
        where vpd.vendor_id = v_vendor_id
          and vpd.product_id = p.id
          and vpd.variant_id is null
          and vpd.status = 'pendiente'
      ) pend on true
      where p.is_active = true
        and not exists (
          select 1 from public.product_variants pv2 where pv2.product_id = p.id
        )
        and (
          p.stock > 0
          or coalesce(vs.quantity, 0) > 0
          or coalesce(pend.pending_quantity, 0) > 0
        )
    ) row
  ), '[]'::json);
end;
$$;

create or replace function public.get_vendor_physical_deliveries(
  p_vendor_id uuid default null,
  p_status public.vendor_delivery_status default 'pendiente'
)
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

  -- Admin (incl. dual-role): null = todos; uuid = ese vendedor.
  if public.is_admin() then
    v_vendor_id := p_vendor_id;
  elsif public.is_vendor() then
    v_vendor_id := auth.uid();
  else
    raise exception 'forbidden';
  end if;

  return coalesce((
    select json_agg(row order by row.created_at desc)
    from (
      select
        vpd.id,
        vpd.vendor_id,
        coalesce(pr.full_name, u.email) as vendor_name,
        vpd.vendor_sale_id,
        vpd.product_id,
        vpd.variant_id,
        vpd.quantity,
        vpd.unit_cost,
        vpd.status,
        vpd.notes,
        vpd.created_at,
        vpd.delivered_at,
        p.name as product_name,
        coalesce(pv.size_label, '') as size_label,
        coalesce(pv.color_label, '') as color_label,
        vs.customer_name,
        vs.customer_phone
      from public.vendor_physical_deliveries vpd
      join public.vendor_sales vs on vs.id = vpd.vendor_sale_id
      join public.products p on p.id = vpd.product_id
      left join public.product_variants pv on pv.id = vpd.variant_id
      left join public.profiles pr on pr.id = vpd.vendor_id
      left join auth.users u on u.id = vpd.vendor_id
      where (p_status is null or vpd.status = p_status)
        and (v_vendor_id is null or vpd.vendor_id = v_vendor_id)
    ) row
  ), '[]'::json);
end;
$$;

-- Movimientos de cartera de vendedores para Contabilidad (detalle).
create or replace function public.get_vendor_ledger_for_accounting(
  p_from date default null,
  p_to date default null,
  p_vendor_id uuid default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from timestamptz;
  v_to timestamptz;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  v_from := coalesce(p_from::timestamptz, date_trunc('day', now() - interval '30 days'));
  v_to := coalesce((p_to + 1)::timestamptz, date_trunc('day', now() + interval '1 day'));

  return coalesce((
    select json_agg(row order by row.created_at desc)
    from (
      select
        vl.id,
        vl.vendor_id,
        coalesce(pr.full_name, u.email) as vendor_name,
        u.email as vendor_email,
        vl.entry_type,
        vl.amount,
        vl.balance_after,
        vl.description,
        vl.created_at
      from public.vendor_ledger vl
      join public.profiles pr on pr.id = vl.vendor_id
      join auth.users u on u.id = vl.vendor_id
      where vl.created_at >= v_from
        and vl.created_at < v_to
        and (p_vendor_id is null or vl.vendor_id = p_vendor_id)
      order by vl.created_at desc
      limit 500
    ) row
  ), '[]'::json);
end;
$$;

grant execute on function public.resolve_staff_vendor_id(uuid) to authenticated;
grant execute on function public.get_vendor_stock_for_staff(uuid) to authenticated;
grant execute on function public.get_vendor_wallet_for_staff(uuid, integer) to authenticated;
grant execute on function public.get_vendor_catalog_inventory(uuid) to authenticated;
grant execute on function public.get_vendor_physical_deliveries(uuid, public.vendor_delivery_status) to authenticated;
grant execute on function public.get_vendor_ledger_for_accounting(date, date, uuid) to authenticated;
