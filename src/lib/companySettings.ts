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
  const { data, error } = await supabase
    .from('warehouses')
    .select('id, code, name, kind, maps_to_store, is_active')
    .order('code')
  if (error) throw error
  return (data ?? []) as Warehouse[]
}

export async function fetchFinancialAccounts(): Promise<FinancialAccount[]> {
  const { data, error } = await supabase
    .from('financial_accounts')
    .select('id, code, name, kind, is_active, opening_balance')
    .order('code')
  if (error) throw error
  return (data ?? []) as FinancialAccount[]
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
  return (data ?? []) as TreasuryBalance[]
}

export async function fetchPaymentMethods(): Promise<PaymentMethod[]> {
  const { data, error } = await supabase
    .from('payment_methods')
    .select('id, code, name, financial_account_id, is_credit, is_active, sort_order')
    .order('sort_order')
  if (error) throw error
  return (data ?? []) as PaymentMethod[]
}
