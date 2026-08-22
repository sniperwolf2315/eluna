-- =============================================================================
-- ELUNA — Bases ERP (empresa, bodegas, tesorería, consecutivos, auditoría)
-- =============================================================================
-- NO modifica catalog_colors, size_scheme ni product_variants (talla/color).
-- NO cambia profiles.is_admin / is_vendor.
-- npx supabase db query --linked --file supabase/migrations/20260822160000_erp_foundation.sql
-- =============================================================================

-- Empresa (una sola fila)
create table if not exists public.company_settings (
  id uuid primary key default gen_random_uuid(),
  is_singleton boolean not null default true unique check (is_singleton),
  nit text,
  legal_name text,
  trade_name text not null default 'ELUNA',
  address text,
  city text default 'Facatativá',
  phone text,
  email text,
  logo_url text,
  tax_regime text,
  tax_responsibilities text,
  currency text not null default 'COP',
  fiscal_year integer,
  inventory_valuation text not null default 'promedio_ponderado',
  rounding_policy text not null default 'cop_50',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.company_settings (trade_name, city, currency, inventory_valuation, rounding_policy)
values ('ELUNA', 'Facatativá', 'COP', 'promedio_ponderado', 'cop_50')
on conflict (is_singleton) do nothing;

drop trigger if exists company_settings_updated_at on public.company_settings;
create trigger company_settings_updated_at
  before update on public.company_settings
  for each row execute function public.set_updated_at();

-- Bodegas / puntos (la tienda virtual es la ubicación store actual)
do $$ begin
  create type public.warehouse_kind as enum ('store', 'physical', 'transit', 'damaged', 'reserved');
exception when duplicate_object then null;
end $$;

create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  kind public.warehouse_kind not null default 'physical',
  maps_to_store boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.warehouses (code, name, kind, maps_to_store) values
  ('TIENDA_ONLINE', 'Tienda virtual', 'store', true),
  ('BODEGA_PRINCIPAL', 'Bodega principal', 'physical', false)
on conflict (code) do nothing;

-- Cuentas financieras (caja, Nequi, bancos…) — no mezclar saldos
do $$ begin
  create type public.financial_account_kind as enum (
    'cash', 'bank', 'wallet', 'gateway', 'other'
  );
exception when duplicate_object then null;
end $$;

create table if not exists public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  kind public.financial_account_kind not null,
  is_active boolean not null default true,
  opening_balance numeric(12, 2) not null default 0,
  created_at timestamptz not null default now()
);

insert into public.financial_accounts (code, name, kind) values
  ('CAJA_GENERAL', 'Caja general', 'cash'),
  ('NEQUI', 'Nequi', 'wallet'),
  ('DAVIPLATA', 'Daviplata', 'wallet'),
  ('BANCO', 'Cuenta bancaria', 'bank'),
  ('WOMPI', 'Pasarela Wompi', 'gateway')
on conflict (code) do nothing;

-- Medios de pago
create table if not exists public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  financial_account_id uuid references public.financial_accounts(id) on delete set null,
  is_credit boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0
);

insert into public.payment_methods (code, name, financial_account_id, is_credit, sort_order)
select v.code, v.name, fa.id, v.is_credit, v.sort_order
from (
  values
    ('efectivo', 'Efectivo', 'CAJA_GENERAL', false, 1),
    ('nequi', 'Nequi', 'NEQUI', false, 2),
    ('daviplata', 'Daviplata', 'DAVIPLATA', false, 3),
    ('transferencia', 'Transferencia bancaria', 'BANCO', false, 4),
    ('wompi', 'Link / Wompi', 'WOMPI', false, 5),
    ('credito', 'Crédito', null, true, 6)
) as v(code, name, account_code, is_credit, sort_order)
left join public.financial_accounts fa on fa.code = v.account_code
on conflict (code) do nothing;

-- Consecutivos de documentos
create table if not exists public.document_sequences (
  doc_type text primary key,
  prefix text not null default '',
  next_number integer not null default 1 check (next_number >= 1)
);

insert into public.document_sequences (doc_type, prefix, next_number) values
  ('entrega_vendedor', 'EMV-', 1),
  ('venta', 'VTA-', 1),
  ('recibo_caja', 'RC-', 1),
  ('compra', 'COM-', 1),
  ('ajuste_inventario', 'AJI-', 1),
  ('cierre_caja', 'CAJ-', 1)
on conflict (doc_type) do nothing;

-- Bitácora (sin borrar historial)
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity text not null,
  entity_id uuid,
  old_value jsonb,
  new_value jsonb,
  reason text,
  ip text,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_log_created on public.audit_log(created_at desc);
create index if not exists idx_audit_log_entity on public.audit_log(entity, entity_id);

-- Tipos de movimiento (el saldo sigue saliendo de movimientos; no se pisa stock a mano)
do $$ begin
  create type public.inventory_movement_kind as enum (
    'traslado',
    'compra',
    'entrada_inicial',
    'venta',
    'entrega_vendedor',
    'devolucion_vendedor',
    'devolucion_cliente',
    'devolucion_proveedor',
    'ajuste_positivo',
    'ajuste_negativo',
    'perdida',
    'dano',
    'obsequio',
    'consumo_interno',
    'reserva',
    'liberacion_reserva'
  );
exception when duplicate_object then null;
end $$;

alter table public.inventory_movements
  add column if not exists movement_kind public.inventory_movement_kind not null default 'traslado';

alter table public.inventory_movements
  add column if not exists unit_cost numeric(12, 2);

alter table public.inventory_movements
  add column if not exists document_type text;

alter table public.inventory_movements
  add column if not exists document_id uuid;

-- Cupos de vendedor: separar mercancía vs deuda (credit_limit actual = deuda)
alter table public.vendor_accounts
  add column if not exists merchandise_limit numeric(12, 2);

alter table public.vendor_accounts
  add column if not exists credit_days integer;

alter table public.vendor_accounts
  add column if not exists commission_percent numeric(6, 2);

alter table public.vendor_accounts
  add column if not exists zone text;

alter table public.vendor_accounts
  add column if not exists vendor_type text;

alter table public.vendor_accounts
  add column if not exists is_blocked boolean not null default false;

comment on column public.vendor_accounts.credit_limit is 'Cupo de deuda financiera del vendedor.';
comment on column public.vendor_accounts.merchandise_limit is 'Cupo máximo de mercancía bajo custodia (costo o precio mayorista).';

-- RLS
alter table public.company_settings enable row level security;
alter table public.warehouses enable row level security;
alter table public.financial_accounts enable row level security;
alter table public.payment_methods enable row level security;
alter table public.document_sequences enable row level security;
alter table public.audit_log enable row level security;

drop policy if exists "company_settings_admin_all" on public.company_settings;
drop policy if exists "company_settings_staff_select" on public.company_settings;
drop policy if exists "warehouses_admin_all" on public.warehouses;
drop policy if exists "warehouses_staff_select" on public.warehouses;
drop policy if exists "financial_accounts_admin_all" on public.financial_accounts;
drop policy if exists "payment_methods_admin_all" on public.payment_methods;
drop policy if exists "payment_methods_staff_select" on public.payment_methods;
drop policy if exists "document_sequences_admin_all" on public.document_sequences;
drop policy if exists "audit_log_admin_select" on public.audit_log;
drop policy if exists "audit_log_admin_insert" on public.audit_log;

create policy "company_settings_admin_all"
  on public.company_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "company_settings_staff_select"
  on public.company_settings for select to authenticated
  using (public.is_staff());

create policy "warehouses_admin_all"
  on public.warehouses for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "warehouses_staff_select"
  on public.warehouses for select to authenticated
  using (public.is_staff());

create policy "financial_accounts_admin_all"
  on public.financial_accounts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "payment_methods_admin_all"
  on public.payment_methods for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "payment_methods_staff_select"
  on public.payment_methods for select to authenticated
  using (public.is_staff());

create policy "document_sequences_admin_all"
  on public.document_sequences for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "audit_log_admin_select"
  on public.audit_log for select to authenticated
  using (public.is_admin());

create policy "audit_log_admin_insert"
  on public.audit_log for insert to authenticated
  with check (public.is_admin());

-- Siguiente número de documento (admin)
create or replace function public.next_document_number(p_doc_type text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text;
  v_number integer;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  update public.document_sequences
  set next_number = next_number + 1
  where doc_type = p_doc_type
  returning prefix, next_number - 1 into v_prefix, v_number;

  if not found then
    raise exception 'unknown_document_type';
  end if;

  return v_prefix || lpad(v_number::text, 5, '0');
end;
$$;

grant execute on function public.next_document_number(text) to authenticated;
