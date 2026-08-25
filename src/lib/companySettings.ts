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
  serves_as_catalog: boolean
  is_active: boolean
  vendor_ids: string[]
}

export type WarehouseKind = 'store' | 'physical' | 'transit' | 'damaged' | 'reserved'

export function warehouseAcceptsVendors(w: Pick<Warehouse, 'is_active' | 'maps_to_store' | 'kind'>): boolean {
  return w.is_active && !w.maps_to_store && w.kind !== 'transit' && w.kind !== 'damaged'
}

export function defaultWarehouseId(warehouses: Pick<Warehouse, 'id' | 'is_active' | 'maps_to_store'>[]): string {
  const active = warehouses.filter((w) => w.is_active)
  return active.find((w) => w.maps_to_store)?.id ?? active[0]?.id ?? ''
}

export function settingsCodeFromName(name: string): string {
  const base = slugify(name)
    .replace(/-/g, '_')
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '')
  return (base || 'NUEVO').slice(0, 40)
}

const warehouseSelect = 'id, code, name, kind, maps_to_store, serves_as_catalog, is_active'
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

function asVendorIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map((id) => String(id)).filter(Boolean)
}

export async function fetchWarehouses(): Promise<Warehouse[]> {
  const { data, error } = await supabase.from('warehouses').select(warehouseSelect).order('code')
  if (error) throw error
  const { data: access, error: accessError } = await supabase.rpc('get_warehouse_vendor_visibility')
  if (accessError) throw accessError
  const rawAccess = typeof access === 'string' ? JSON.parse(access) : access
  const byWarehouse = new Map<string, string[]>()
  for (const row of Array.isArray(rawAccess) ? rawAccess : []) {
    byWarehouse.set(String(row.warehouse_id), asVendorIds(row.vendor_ids))
  }
  return (data ?? []).map((row) => {
    const warehouse = row as Omit<Warehouse, 'vendor_ids'>
    return {
      ...warehouse,
      serves_as_catalog: Boolean(warehouse.serves_as_catalog),
      vendor_ids: byWarehouse.get(warehouse.id) ?? [],
    }
  })
}

export async function createWarehouse(input: {
  name: string
  code?: string
  kind: WarehouseKind
  mapsToStore?: boolean
  servesAsCatalog?: boolean
  vendorIds?: string[]
}): Promise<Warehouse> {
  const servesAsCatalog =
    warehouseAcceptsVendors({
      is_active: true,
      maps_to_store: input.kind === 'store' ? Boolean(input.mapsToStore) : false,
      kind: input.kind,
    }) && Boolean(input.servesAsCatalog)
  const { data, error } = await supabase
    .from('warehouses')
    .insert({
      name: input.name.trim(),
      code: (input.code?.trim() || settingsCodeFromName(input.name)).toUpperCase(),
      kind: input.kind,
      maps_to_store: input.kind === 'store' ? Boolean(input.mapsToStore) : false,
      serves_as_catalog: servesAsCatalog,
      is_active: true,
    })
    .select(warehouseSelect)
    .single()
  if (error) throw error
  if (servesAsCatalog) {
    const { error: visError } = await supabase.rpc('save_warehouse_vendor_visibility', {
      p_warehouse_id: data.id,
      p_serves_as_catalog: true,
      p_vendor_ids: input.vendorIds ?? [],
    })
    if (visError) throw visError
  }
  return {
    ...(data as Omit<Warehouse, 'vendor_ids'>),
    serves_as_catalog: servesAsCatalog,
    vendor_ids: servesAsCatalog ? input.vendorIds ?? [] : [],
  }
}

export async function updateWarehouse(
  id: string,
  patch: {
    name: string
    code: string
    kind: WarehouseKind
    mapsToStore: boolean
    servesAsCatalog: boolean
    isActive: boolean
    vendorIds: string[]
  }
): Promise<Warehouse> {
  const servesAsCatalog =
    warehouseAcceptsVendors({
      is_active: patch.isActive,
      maps_to_store: patch.kind === 'store' ? patch.mapsToStore : false,
      kind: patch.kind,
    }) && patch.servesAsCatalog
  const { data, error } = await supabase
    .from('warehouses')
    .update({
      name: patch.name.trim(),
      code: patch.code.trim().toUpperCase(),
      kind: patch.kind,
      maps_to_store: patch.kind === 'store' ? patch.mapsToStore : false,
      serves_as_catalog: servesAsCatalog,
      is_active: patch.isActive,
    })
    .eq('id', id)
    .select(warehouseSelect)
    .single()
  if (error) throw error
  const { error: visError } = await supabase.rpc('save_warehouse_vendor_visibility', {
    p_warehouse_id: id,
    p_serves_as_catalog: servesAsCatalog,
    p_vendor_ids: servesAsCatalog ? patch.vendorIds : [],
  })
  if (visError) throw visError
  return {
    ...(data as Omit<Warehouse, 'vendor_ids'>),
    serves_as_catalog: servesAsCatalog,
    vendor_ids: servesAsCatalog ? patch.vendorIds : [],
  }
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

export async function saveVendorWarehouseAccess(vendorId: string, warehouseIds: string[]): Promise<void> {
  const { error } = await supabase.rpc('save_vendor_warehouse_access', {
    p_vendor_id: vendorId,
    p_warehouse_ids: warehouseIds,
  })
  if (error) throw error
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
