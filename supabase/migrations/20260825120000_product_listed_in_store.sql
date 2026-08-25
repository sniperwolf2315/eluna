-- La tienda virtual de Eluna solo muestra productos cargados en la bodega
-- "tienda virtual" (maps_to_store). El resto queda en catálogo interno / vendedores.

alter table public.products
  add column if not exists listed_in_store boolean not null default true;

comment on column public.products.listed_in_store is
  'Si es true, el producto aparece en la web de Eluna (novedades, catálogo, ficha). False = solo catálogo interno y bodegas físicas / vendedores.';

create index if not exists idx_products_listed_in_store
  on public.products (listed_in_store)
  where is_active = true;

-- Productos que solo tienen existencias en bodegas físicas: no son vitrina online.
update public.products p
set listed_in_store = false
where listed_in_store = true
  and coalesce(p.stock, 0) <= 0
  and not exists (
    select 1
    from public.product_variants pv
    where pv.product_id = p.id
      and pv.stock > 0
  )
  and to_regclass('public.warehouse_stock') is not null
  and exists (
    select 1
    from public.warehouse_stock ws
    join public.warehouses w on w.id = ws.warehouse_id
    where ws.product_id = p.id
      and ws.quantity > 0
      and coalesce(w.maps_to_store, false) = false
  );

drop policy if exists "products_public_read" on public.products;
create policy "products_public_read"
  on public.products for select
  using (is_active = true and listed_in_store = true);

drop policy if exists "product_images_public_read" on public.product_images;
create policy "product_images_public_read"
  on public.product_images for select
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id
        and p.is_active = true
        and p.listed_in_store = true
    )
  );

drop policy if exists "product_variants_public_read" on public.product_variants;
create policy "product_variants_public_read"
  on public.product_variants for select
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id
        and p.is_active = true
        and p.listed_in_store = true
    )
  );

-- Si el stock entra a la bodega de tienda virtual, el producto pasa a la vitrina.
create or replace function public.restore_stock_for_line(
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

  if p_variant_id is not null then
    update public.product_variants
    set stock = stock + p_quantity
    where id = p_variant_id
      and product_id = p_product_id;
  else
    update public.products
    set stock = stock + p_quantity
    where id = p_product_id;
  end if;

  update public.products
  set listed_in_store = true
  where id = p_product_id
    and listed_in_store = false;
end;
$$;
