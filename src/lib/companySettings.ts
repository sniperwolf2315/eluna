import { slugify } from '@/lib/format'
import { supabase } from '@/lib/supabase'

export interface CompanySettings {
  id: string
  nit: string | null
  legal_name: string | null
  trade_name: string
  address: string | null
  city: string | null
  phone: string | null
  email: string | null
  logo_url: string | null
  tax_regime: string | null
  tax_responsibilities: string | null
  currency: string
  fiscal_year: number | null
  inventory_valuation: string
  rounding_policy: string
  updated_at: string
}

export interface FinancialAccount {
  id: string
  code: string
  name: string
  kind: 'cash' | 'bank' | 'wallet' | 'gateway' | 'other'
  is_active: boolean
  opening_balance: number
}

export type FinancialAccountKind = FinancialAccount['kind']

export interface PaymentMethod {
  id: string
  code: string
  name: string
  financial_account_id: string | null
  is_credit: boolean
  is_active: boolean
  sort_order: number
}

export interface Warehouse {
  id: string
  code: string
  name: string
  kind: string
  maps_to_store: boolean
  is_active: boolean
}

export type WarehouseKind = 'store' | 'physical' | 'transit' | 'damaged' | 'reserved'

export function settingsCodeFromName(name: string): string {
  const base = slugify(name)
    .replace(/-/g, '_')
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '')
  return (base || 'NUEVO').slice(0, 40)
}

const warehouseSelect = 'id, code, name, kind, maps_to_store, is_active'
const accountSelect = 'id, code, name, kind, is_active, opening_balance'
const methodSelect = 'id, code, name, financial_account_id, is_credit, is_active, sort_order'

export async function fetchCompanySettings(): Promise<CompanySettings> {
  const { data, error } = await supabase
    .from('company_settings')
    .select(
      'id, nit, legal_name, trade_name, address, city, phone, email, logo_url, tax_regime, tax_responsibilities, currency, fiscal_year, inventory_valuation, rounding_policy, updated_at'
    )
    .eq('is_singleton', true)
    .single()
  if (error) throw error
  return data as CompanySettings
}

export async function updateCompanySettings(
  id: string,
  patch: Partial<
    Pick<
      CompanySettings,
      | 'nit'
      | 'legal_name'
      | 'trade_name'
      | 'address'
      | 'city'
      | 'phone'
      | 'email'
      | 'logo_url'
      | 'tax_regime'
      | 'tax_responsibilities'
      | 'fiscal_year'
      | 'inventory_valuation'
    >
  >
): Promise<CompanySettings> {
  const { data, error } = await supabase
    .from('company_settings')
    .update(patch)
    .eq('id', id)
    .select(
      'id, nit, legal_name, trade_name, address, city, phone, email, logo_url, tax_regime, tax_responsibilities, currency, fiscal_year, inventory_valuation, rounding_policy, updated_at'
    )
    .single()
  if (error) throw error
  return data as CompanySettings
}

export async function fetchWarehouses(): Promise<Warehouse[]> {
  const { data, error } = await supabase.from('warehouses').select(warehouseSelect).order('code')
  if (error) throw error
  return (data ?? []) as Warehouse[]
}

export async function createWarehouse(input: {
  name: string
  code?: string
  kind: WarehouseKind
  mapsToStore?: boolean
}): Promise<Warehouse> {
  const { data, error } = await supabase
    .from('warehouses')
    .insert({
      name: input.name.trim(),
      code: (input.code?.trim() || settingsCodeFromName(input.name)).toUpperCase(),
      kind: input.kind,
      maps_to_store: input.kind === 'store' ? Boolean(input.mapsToStore) : false,
      is_active: true,
    })
    .select(warehouseSelect)
    .single()
  if (error) throw error
  return data as Warehouse
}

export async function updateWarehouse(
  id: string,
  patch: {
    name: string
    code: string
    kind: WarehouseKind
    mapsToStore: boolean
    isActive: boolean
  }
): Promise<Warehouse> {
  const { data, error } = await supabase
    .from('warehouses')
    .update({
      name: patch.name.trim(),
      code: patch.code.trim().toUpperCase(),
      kind: patch.kind,
      maps_to_store: patch.kind === 'store' ? patch.mapsToStore : false,
      is_active: patch.isActive,
    })
    .eq('id', id)
    .select(warehouseSelect)
    .single()
  if (error) throw error
  return data as Warehouse
}

function isForeignKeyError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  return error.code === '23503' || /foreign key/i.test(error.message ?? '')
}

export async function deleteWarehouse(id: string): Promise<'deleted' | 'deactivated'> {
  const { error } = await supabase.from('warehouses').delete().eq('id', id)
  if (!error) return 'deleted'
  if (!isForeignKeyError(error)) throw error
  const { error: upErr } = await supabase.from('warehouses').update({ is_active: false }).eq('id', id)
  if (upErr) throw upErr
  return 'deactivated'
}

export async function fetchFinancialAccounts(): Promise<FinancialAccount[]> {
  const { data, error } = await supabase.from('financial_accounts').select(accountSelect).order('code')
  if (error) throw error
  return (data ?? []) as FinancialAccount[]
}

export async function createFinancialAccount(input: {
  name: string
  code?: string
  kind: FinancialAccountKind
  openingBalance?: number
}): Promise<FinancialAccount> {
  const { data, error } = await supabase
    .from('financial_accounts')
    .insert({
      name: input.name.trim(),
      code: (input.code?.trim() || settingsCodeFromName(input.name)).toUpperCase(),
      kind: input.kind,
      opening_balance: input.openingBalance ?? 0,
      is_active: true,
    })
    .select(accountSelect)
    .single()
  if (error) throw error
  return data as FinancialAccount
}

export async function updateFinancialAccount(
  id: string,
  patch: {
    name: string
    code: string
    kind: FinancialAccountKind
    openingBalance: number
    isActive: boolean
  }
): Promise<FinancialAccount> {
  const { data, error } = await supabase
    .from('financial_accounts')
    .update({
      name: patch.name.trim(),
      code: patch.code.trim().toUpperCase(),
      kind: patch.kind,
      opening_balance: patch.openingBalance,
      is_active: patch.isActive,
    })
    .eq('id', id)
    .select(accountSelect)
    .single()
  if (error) throw error
  return data as FinancialAccount
}

export async function deleteFinancialAccount(id: string): Promise<'deleted' | 'deactivated'> {
  const { error } = await supabase.from('financial_accounts').delete().eq('id', id)
  if (!error) return 'deleted'
  if (!isForeignKeyError(error)) throw error
  const { error: upErr } = await supabase
    .from('financial_accounts')
    .update({ is_active: false })
    .eq('id', id)
  if (upErr) throw upErr
  return 'deactivated'
}

export async function updateFinancialAccountOpening(
  id: string,
  openingBalance: number
): Promise<void> {
  const { error } = await supabase
    .from('financial_accounts')
    .update({ opening_balance: openingBalance })
    .eq('id', id)
  if (error) throw error
}

export interface TreasuryBalance {
  id: string
  code: string
  name: string
  kind: FinancialAccount['kind']
  opening_balance: number
  balance: number
}

export async function fetchTreasuryBalances(): Promise<TreasuryBalance[]> {
  const { data, error } = await supabase.rpc('get_treasury_balances')
  if (error) throw error
  const raw = typeof data === 'string' ? JSON.parse(data) : data
  return Array.isArray(raw) ? (raw as TreasuryBalance[]) : []
}

export async function fetchPaymentMethods(): Promise<PaymentMethod[]> {
  const { data, error } = await supabase
    .from('payment_methods')
    .select(methodSelect)
    .order('sort_order')
  if (error) throw error
  return (data ?? []) as PaymentMethod[]
}

export async function createPaymentMethod(input: {
  name: string
  code?: string
  financialAccountId: string | null
  isCredit: boolean
  sortOrder?: number
}): Promise<PaymentMethod> {
  const { data, error } = await supabase
    .from('payment_methods')
    .insert({
      name: input.name.trim(),
      code: (input.code?.trim() || settingsCodeFromName(input.name)).toLowerCase(),
      financial_account_id: input.isCredit ? null : input.financialAccountId,
      is_credit: input.isCredit,
      is_active: true,
      sort_order: input.sortOrder ?? 10,
    })
    .select(methodSelect)
    .single()
  if (error) throw error
  return data as PaymentMethod
}

export async function updatePaymentMethod(
  id: string,
  patch: {
    name: string
    code: string
    financialAccountId: string | null
    isCredit: boolean
    isActive: boolean
    sortOrder: number
  }
): Promise<PaymentMethod> {
  const { data, error } = await supabase
    .from('payment_methods')
    .update({
      name: patch.name.trim(),
      code: patch.code.trim().toLowerCase(),
      financial_account_id: patch.isCredit ? null : patch.financialAccountId,
      is_credit: patch.isCredit,
      is_active: patch.isActive,
      sort_order: patch.sortOrder,
    })
    .eq('id', id)
    .select(methodSelect)
    .single()
  if (error) throw error
  return data as PaymentMethod
}

export async function deletePaymentMethod(id: string): Promise<'deleted' | 'deactivated'> {
  const { error } = await supabase.from('payment_methods').delete().eq('id', id)
  if (!error) return 'deleted'
  if (!isForeignKeyError(error)) throw error
  const { error: upErr } = await supabase
    .from('payment_methods')
    .update({ is_active: false })
    .eq('id', id)
  if (upErr) throw upErr
  return 'deactivated'
}
