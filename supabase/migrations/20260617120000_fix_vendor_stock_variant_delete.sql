-- Evita duplicados en vendor_stock al borrar variantes (variant_id → null)
-- npx supabase db query -f supabase/migrations/20260617120000_fix_vendor_stock_variant_delete.sql --linked

create or replace function public.merge_vendor_stock_rows(
  p_keep_id uuid,
  p_merge_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_merge_qty integer;
  v_merge_cost numeric(12, 2);
begin
  select quantity, unit_cost
  into v_merge_qty, v_merge_cost
  from public.vendor_stock
  where id = p_merge_id;

  if not found then
    return;
  end if;

  update public.vendor_stock
  set quantity = quantity + v_merge_qty,
      unit_cost = greatest(unit_cost, v_merge_cost)
  where id = p_keep_id;

  delete from public.vendor_stock where id = p_merge_id;
end;
$$;

create or replace function public.handle_vendor_stock_before_variant_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_existing_id uuid;
begin
  for r in
    select vs.id, vs.vendor_id, vs.product_id, vs.quantity, vs.unit_cost
    from public.vendor_stock vs
    where vs.variant_id = old.id
  loop
    select vs2.id
    into v_existing_id
    from public.vendor_stock vs2
    where vs2.vendor_id = r.vendor_id
      and vs2.product_id = r.product_id
      and vs2.variant_id is null
      and vs2.id <> r.id
    limit 1;

    if v_existing_id is not null then
      perform public.merge_vendor_stock_rows(v_existing_id, r.id);
    else
      update public.vendor_stock
      set variant_id = null
      where id = r.id;
    end if;
  end loop;

  return old;
end;
$$;

drop trigger if exists vendor_stock_before_variant_delete on public.product_variants;
create trigger vendor_stock_before_variant_delete
  before delete on public.product_variants
  for each row execute function public.handle_vendor_stock_before_variant_delete();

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
declare
  v_unit_cost numeric(12, 2);
  v_existing_id uuid;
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

  if found then
    return;
  end if;

  select coalesce(p.vendor_price, p.price)
  into v_unit_cost
  from public.products p
  where p.id = p_product_id;

  if p_variant_id is null then
    select id into v_existing_id
    from public.vendor_stock
    where vendor_id = p_vendor_id
      and product_id = p_product_id
      and variant_id is null
    limit 1;

    if v_existing_id is not null then
      update public.vendor_stock
      set quantity = quantity + p_quantity
      where id = v_existing_id;
      return;
    end if;
  end if;

  insert into public.vendor_stock (vendor_id, product_id, variant_id, quantity, unit_cost)
  values (p_vendor_id, p_product_id, p_variant_id, p_quantity, v_unit_cost);
end;
$$;

-- Consolidar filas duplicadas existentes (variant_id nulo)
do $$
declare
  grp record;
  dup record;
  v_keep_id uuid;
begin
  for grp in
    select vendor_id, product_id
    from public.vendor_stock
    where variant_id is null
    group by vendor_id, product_id
    having count(*) > 1
  loop
    select id into v_keep_id
    from public.vendor_stock
    where vendor_id = grp.vendor_id
      and product_id = grp.product_id
      and variant_id is null
    order by quantity desc, created_at
    limit 1;

    for dup in
      select vs.id as merge_id
      from public.vendor_stock vs
      where vs.vendor_id = grp.vendor_id
        and vs.product_id = grp.product_id
        and vs.variant_id is null
        and vs.id <> v_keep_id
    loop
      perform public.merge_vendor_stock_rows(v_keep_id, dup.merge_id);
    end loop;
  end loop;
end;
$$;
