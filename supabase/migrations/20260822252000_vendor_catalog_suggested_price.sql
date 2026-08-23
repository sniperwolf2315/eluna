-- Catálogo de vendedor: precio sugerido (público) + valor de compra (mayorista).
-- El vendedor con bodega asignada ve todo el catálogo de esa bodega, aunque el stock sea 0.

create or replace function public.get_vendor_catalog_inventory(p_vendor_id uuid default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendor_id uuid;
  v_can_catalog boolean;
begin
  v_vendor_id := public.resolve_staff_vendor_id(p_vendor_id);
  v_can_catalog := public.vendor_has_catalog_access(v_vendor_id);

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
        p.price as suggested_price,
        p.sale_price as sale_price,
        v_can_catalog as catalog_access,
        cat.store_quantity,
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
      cross join lateral (
        select public.vendor_catalog_quantity(v_vendor_id, p.id, pv.id, pv.stock) as store_quantity
      ) cat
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
          v_can_catalog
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
        p.price as suggested_price,
        p.sale_price as sale_price,
        v_can_catalog as catalog_access,
        cat.store_quantity,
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
      cross join lateral (
        select public.vendor_catalog_quantity(v_vendor_id, p.id, null, p.stock) as store_quantity
      ) cat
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
          v_can_catalog
          or coalesce(vs.quantity, 0) > 0
          or coalesce(pend.pending_quantity, 0) > 0
        )
    ) row
  ), '[]'::json);
end;
$$;

grant execute on function public.get_vendor_catalog_inventory(uuid) to authenticated;
