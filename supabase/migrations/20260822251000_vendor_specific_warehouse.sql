-- =============================================================================
-- Acceso de vendedor a bodegas concretas (por id), no por tipo.
-- La tienda online, tránsito y dañado no se asignan como catálogo.
-- =============================================================================

create or replace function public.warehouse_accepts_vendors(p_warehouse_id uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce((
    select w.is_active
      and not w.maps_to_store
      and w.kind not in ('transit'::public.warehouse_kind, 'damaged'::public.warehouse_kind)
    from public.warehouses w
    where w.id = p_warehouse_id
  ), false);
$$;

create or replace function public.save_warehouse_vendor_visibility(
  p_warehouse_id uuid,
  p_serves_as_catalog boolean,
  p_vendor_ids uuid[]
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[] := coalesce(p_vendor_ids, '{}');
  v_catalog boolean := coalesce(p_serves_as_catalog, false);
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if not exists (select 1 from public.warehouses where id = p_warehouse_id) then
    raise exception 'warehouse_not_found';
  end if;

  if not public.warehouse_accepts_vendors(p_warehouse_id) then
    v_catalog := false;
    v_ids := '{}';
  end if;

  update public.warehouses
  set serves_as_catalog = v_catalog
  where id = p_warehouse_id;

  delete from public.warehouse_vendor_visibility
  where warehouse_id = p_warehouse_id;

  if v_catalog and array_length(v_ids, 1) is not null then
    insert into public.warehouse_vendor_visibility (warehouse_id, vendor_id)
    select p_warehouse_id, p.id
    from public.profiles p
    where p.id = any (v_ids)
      and p.is_vendor = true
    on conflict do nothing;
  end if;

  return public.get_warehouse_vendor_visibility();
end;
$$;

create or replace function public.save_vendor_warehouse_access(
  p_vendor_id uuid,
  p_warehouse_ids uuid[]
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[] := coalesce(p_warehouse_ids, '{}');
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if not exists (select 1 from public.profiles p where p.id = p_vendor_id) then
    raise exception 'user_not_found';
  end if;

  delete from public.warehouse_vendor_visibility
  where vendor_id = p_vendor_id;

  if exists (select 1 from public.profiles p where p.id = p_vendor_id and p.is_vendor) then
    insert into public.warehouse_vendor_visibility (warehouse_id, vendor_id)
    select w.id, p_vendor_id
    from public.warehouses w
    where w.id = any (v_ids)
      and public.warehouse_accepts_vendors(w.id)
    on conflict do nothing;

    update public.warehouses w
    set serves_as_catalog = true
    where w.id in (
      select warehouse_id
      from public.warehouse_vendor_visibility
      where vendor_id = p_vendor_id
    );
  end if;

  return public.get_warehouse_vendor_visibility();
end;
$$;

grant execute on function public.warehouse_accepts_vendors(uuid) to authenticated;
grant execute on function public.save_warehouse_vendor_visibility(uuid, boolean, uuid[]) to authenticated;
grant execute on function public.save_vendor_warehouse_access(uuid, uuid[]) to authenticated;
