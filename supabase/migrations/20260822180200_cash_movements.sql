-- =============================================================================
-- Tesorería: movimientos de caja/bancos al registrar gastos.
-- Depende de company_settings / financial_accounts (20260822160000).
-- NO borra usuarios, productos, imágenes, colores ni tallas.
-- =============================================================================

create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  financial_account_id uuid not null references public.financial_accounts(id),
  amount numeric(12, 2) not null,
  kind text not null,
  description text,
  occurred_on date not null default current_date,
  expense_id uuid references public.business_expenses(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_cash_movements_account on public.cash_movements(financial_account_id, occurred_on);
create index if not exists idx_cash_movements_expense on public.cash_movements(expense_id);

alter table public.cash_movements enable row level security;

drop policy if exists "cash_movements_admin_all" on public.cash_movements;
create policy "cash_movements_admin_all"
  on public.cash_movements for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop function if exists public.create_business_expense(public.expense_type, numeric, text, date, uuid, uuid);

create or replace function public.create_business_expense(
  p_expense_type public.expense_type,
  p_amount numeric,
  p_description text,
  p_expense_date date,
  p_supplier_id uuid default null,
  p_order_id uuid default null,
  p_financial_account_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := gen_random_uuid();
  v_amount numeric(12, 2);
  v_account uuid;
  v_kind text;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  v_amount := public.round_cop_up(p_amount);
  if v_amount <= 0 then
    raise exception 'invalid_amount';
  end if;

  insert into public.business_expenses (
    id, expense_type, amount, description, expense_date, supplier_id, order_id, created_by
  ) values (
    v_id, p_expense_type, v_amount, trim(p_description), coalesce(p_expense_date, current_date),
    p_supplier_id, p_order_id, auth.uid()
  );

  v_account := p_financial_account_id;
  if v_account is null then
    select id into v_account
    from public.financial_accounts
    where is_active
    order by case code when 'CAJA_GENERAL' then 0 else 1 end, code
    limit 1;
  end if;

  if v_account is not null then
    v_kind := case
      when p_expense_type in ('proveedor', 'inversion_mercancia') then 'pago_proveedor'
      else 'gasto_negocio'
    end;
    insert into public.cash_movements (
      financial_account_id, amount, kind, description, occurred_on, expense_id, created_by
    ) values (
      v_account, -v_amount, v_kind, trim(p_description),
      coalesce(p_expense_date, current_date), v_id, auth.uid()
    );
  end if;

  return v_id;
end;
$$;

grant execute on function public.create_business_expense(
  public.expense_type, numeric, text, date, uuid, uuid, uuid
) to authenticated;

create or replace function public.get_treasury_balances()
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
    select json_agg(row order by row.code)
    from (
      select
        fa.id,
        fa.code,
        fa.name,
        fa.kind,
        fa.opening_balance,
        fa.opening_balance + coalesce((
          select sum(cm.amount) from public.cash_movements cm
          where cm.financial_account_id = fa.id
        ), 0) as balance
      from public.financial_accounts fa
      where fa.is_active
    ) row
  ), '[]'::json);
end;
$$;

grant execute on function public.get_treasury_balances() to authenticated;
