-- Teléfono del vendedor para facturas físicas / WhatsApp.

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
        p.phone,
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

grant execute on function public.get_vendors_for_admin() to authenticated;
