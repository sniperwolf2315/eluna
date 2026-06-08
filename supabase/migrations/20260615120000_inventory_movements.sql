-- Control de inventario: vista unificada, transferencias y registro de movimientos
-- npx supabase db query -f supabase/migrations/20260615120000_inventory_movements.sql --linked

do $$ begin
  create type public.inventory_location as enum ('store', 'vendor');
exception when duplicate_object then null;
end $$;

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  variant_id uuid references public.product_variants(id) on delete set null,
  quantity integer not null check (quantity > 0),
  from_location public.inventory_location not null,
  from_vendor_id uuid references auth.users(id) on delete set null,
  to_location public.inventory_location not null,
  to_vendor_id uuid references auth.users(id) on delete set null,
  product_name text not null,
  size_label text not null default '',
  color_label text not null default '',
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint inventory_movements_from_vendor_chk check (
    (from_location = 'store' and from_vendor_id is null)
    or (from_location = 'vendor' and from_vendor_id is not null)
  ),
  constraint inventory_movements_to_vendor_chk check (
    (to_location = 'store' and to_vendor_id is null)
    or (to_location = 'vendor' and to_vendor_id is not null)
  ),
  constraint inventory_movements_different_dest check (
    from_location <> to_location
    or from_vendor_id is distinct from to_vendor_id
  )
);

create index if not exists idx_inventory_movements_created
  on public.inventory_movements(created_at desc);
create index if not exists idx_inventory_movements_from_vendor
  on public.inventory_movements(from_vendor_id, created_at desc);
create index if not exists idx_inventory_movements_to_vendor
  on public.inventory_movements(to_vendor_id, created_at desc);

alter table public.inventory_movements enable row level security;

drop policy if exists "inventory_movements_admin_all" on public.inventory_movements;
drop policy if exists "inventory_movements_vendor_select" on public.inventory_movements;

create policy "inventory_movements_admin_all"
  on public.inventory_movements for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "inventory_movements_vendor_select"
  on public.inventory_movements for select to authenticated
  using (
    public.is_vendor()
    and (from_vendor_id = auth.uid() or to_vendor_id = auth.uid())
  );

create or replace function public.get_inventory_overview()
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  return json_build_object(
    'vendors', coalesce((
      select json_agg(row order by row.vendor_name)
      from (
        select p.id as vendor_id, coalesce(p.full_name, u.email) as vendor_name
        from public.profiles p
        join auth.users u on u.id = p.id
        where p.is_vendor = true
      ) row
    ), '[]'::json),
    'lines', coalesce((
      select json_agg(row order by row.product_name, row.size_label, row.color_label)
      from (
        select
          t.product_id,
          t.variant_id,
          t.product_name,
          t.size_label,
          t.color_label,
          t.store_quantity,
          coalesce(t.vendor_stocks, '[]'::json) as vendor_stocks,
          t.store_quantity + coalesce(t.vendor_total, 0) as total_quantity
        from (
          select
            p.id as product_id,
            pv.id as variant_id,
            p.name as product_name,
            coalesce(pv.size_label, '') as size_label,
            coalesce(pv.color_label, '') as color_label,
            pv.stock as store_quantity,
            (
              select coalesce(sum(vs.quantity), 0)
              from public.vendor_stock vs
              where vs.product_id = p.id
                and (
                  (vs.variant_id is null and pv.id is null)
                  or vs.variant_id = pv.id
                )
            ) as vendor_total,
            (
              select json_agg(
                json_build_object(
                  'vendor_id', vs.vendor_id,
                  'vendor_name', coalesce(pr.full_name, u.email),
                  'quantity', vs.quantity
                )
                order by coalesce(pr.full_name, u.email)
              )
              from public.vendor_stock vs
              join public.profiles pr on pr.id = vs.vendor_id
              join auth.users u on u.id = vs.vendor_id
              where vs.product_id = p.id
                and vs.quantity > 0
                and (
                  (vs.variant_id is null and pv.id is null)
                  or vs.variant_id = pv.id
                )
            ) as vendor_stocks
          from public.products p
          join public.product_variants pv on pv.product_id = p.id
          where p.is_active = true

          union all

          select
            p.id,
            null::uuid,
            p.name,
            '',
            '',
            p.stock,
            (
              select coalesce(sum(vs.quantity), 0)
              from public.vendor_stock vs
              where vs.product_id = p.id and vs.variant_id is null
            ),
            (
              select json_agg(
                json_build_object(
                  'vendor_id', vs.vendor_id,
                  'vendor_name', coalesce(pr.full_name, u.email),
                  'quantity', vs.quantity
                )
                order by coalesce(pr.full_name, u.email)
              )
              from public.vendor_stock vs
              join public.profiles pr on pr.id = vs.vendor_id
              join auth.users u on u.id = vs.vendor_id
              where vs.product_id = p.id
                and vs.variant_id is null
                and vs.quantity > 0
            )
          from public.products p
          where p.is_active = true
            and not exists (
              select 1 from public.product_variants pv2 where pv2.product_id = p.id
            )
        ) t
        where t.store_quantity > 0
          or coalesce(t.vendor_total, 0) > 0
      ) row
    ), '[]'::json)
  );
end;
$$;

create or replace function public.transfer_inventory(
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer,
  p_from_location public.inventory_location,
  p_from_vendor_id uuid,
  p_to_location public.inventory_location,
  p_to_vendor_id uuid,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_movement_id uuid := gen_random_uuid();
  v_product_name text;
  v_size_label text := '';
  v_color_label text := '';
  v_is_vendor_from boolean;
  v_is_vendor_to boolean;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'invalid_quantity';
  end if;

  if p_from_location = p_to_location
    and p_from_vendor_id is not distinct from p_to_vendor_id then
    raise exception 'same_location';
  end if;

  if p_from_location = 'store' and p_from_vendor_id is not null then
    raise exception 'invalid_from_vendor';
  end if;

  if p_from_location = 'vendor' and p_from_vendor_id is null then
    raise exception 'from_vendor_required';
  end if;

  if p_to_location = 'store' and p_to_vendor_id is not null then
    raise exception 'invalid_to_vendor';
  end if;

  if p_to_location = 'vendor' and p_to_vendor_id is null then
    raise exception 'to_vendor_required';
  end if;

  select p.name into v_product_name
  from public.products p
  where p.id = p_product_id and p.is_active = true;

  if not found then
    raise exception 'product_not_found';
  end if;

  if p_variant_id is not null then
    select coalesce(pv.size_label, ''), coalesce(pv.color_label, '')
    into v_size_label, v_color_label
    from public.product_variants pv
    where pv.id = p_variant_id and pv.product_id = p_product_id;

    if not found then
      raise exception 'variant_not_found';
    end if;
  end if;

  if p_from_location = 'vendor' then
    select coalesce(is_vendor, false) into v_is_vendor_from
    from public.profiles where id = p_from_vendor_id;
    if not v_is_vendor_from then
      raise exception 'not_a_vendor';
    end if;
  end if;

  if p_to_location = 'vendor' then
    select coalesce(is_vendor, false) into v_is_vendor_to
    from public.profiles where id = p_to_vendor_id;
    if not v_is_vendor_to then
      raise exception 'not_a_vendor';
    end if;
  end if;

  if p_from_location = 'store' then
    perform public.decrement_stock_for_line(p_product_id, p_variant_id, p_quantity);
  else
    perform public.decrement_vendor_stock(
      p_from_vendor_id, p_product_id, p_variant_id, p_quantity
    );
  end if;

  if p_to_location = 'store' then
    perform public.restore_stock_for_line(p_product_id, p_variant_id, p_quantity);
  else
    perform public.restore_vendor_stock(
      p_to_vendor_id, p_product_id, p_variant_id, p_quantity
    );
  end if;

  insert into public.inventory_movements (
    id, product_id, variant_id, quantity,
    from_location, from_vendor_id,
    to_location, to_vendor_id,
    product_name, size_label, color_label,
    notes, created_by
  ) values (
    v_movement_id, p_product_id, p_variant_id, p_quantity,
    p_from_location, p_from_vendor_id,
    p_to_location, p_to_vendor_id,
    v_product_name, v_size_label, v_color_label,
    nullif(trim(p_notes), ''), auth.uid()
  );

  return v_movement_id;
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

grant execute on function public.get_inventory_overview() to authenticated;
grant execute on function public.transfer_inventory(
  uuid, uuid, integer, public.inventory_location, uuid,
  public.inventory_location, uuid, text
) to authenticated;
grant execute on function public.list_inventory_movements(integer, uuid) to authenticated;
