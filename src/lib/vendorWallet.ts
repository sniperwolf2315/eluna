import { supabase } from '@/lib/supabase'

export type VendorLedgerType = 'asignacion' | 'venta' | 'abono' | 'ajuste'

export interface VendorListItem {
  vendor_id: string
  email: string
  full_name: string | null
  balance_owed: number
  credit_limit: number | null
}

export interface VendorStockLine {
  id: string
  vendor_id: string
  product_id: string
  variant_id: string | null
  quantity: number
  unit_cost: number
  product_name: string
  product_slug: string
  size_label: string
  color_label: string
  image_url: string | null
}

export interface VendorLedgerEntry {
  id: string
  entry_type: VendorLedgerType
  amount: number
  balance_after: number
  description: string | null
  reference_id: string | null
  created_at: string
}

export interface VendorWalletAccount {
  vendor_id: string
  balance_owed: number
  credit_limit: number | null
  notes: string | null
  is_current: boolean
  vendor_name: string | null
  vendor_email: string
}

export interface VendorWallet {
  account: VendorWalletAccount
  ledger: VendorLedgerEntry[]
}

function walletErrorMessage(err: unknown): string | null {
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: string }).message)
      : String(err)
  if (msg.includes('credit_limit_exceeded')) {
    return 'El vendedor superaría su límite de crédito.'
  }
  if (msg.includes('payment_exceeds_balance')) {
    return 'El abono supera la deuda actual.'
  }
  if (msg.includes('insufficient_vendor_stock')) {
    return 'No tienes unidades asignadas suficientes de ese producto.'
  }
  if (msg.includes('not_a_vendor')) {
    return 'El usuario seleccionado no es vendedor.'
  }
  if (msg.includes('vendor_required')) {
    return 'Selecciona un vendedor.'
  }
  if (msg.includes('description_required')) {
    return 'Indica el motivo del cargo.'
  }
  if (msg.includes('ledger_entry_not_found')) {
    return 'Movimiento no encontrado.'
  }
  return null
}

export function ledgerTypeLabel(type: VendorLedgerType): string {
  switch (type) {
    case 'asignacion':
      return 'Asignación'
    case 'venta':
      return 'Venta'
    case 'abono':
      return 'Abono'
    case 'ajuste':
      return 'Ajuste'
  }
}

export function walletStatusLabel(account: VendorWalletAccount): string {
  if (account.balance_owed <= 0) return 'Al día'
  if (
    account.credit_limit != null &&
    account.balance_owed > account.credit_limit
  ) {
    return 'Sobre límite de crédito'
  }
  return 'Saldo pendiente'
}

export async function fetchVendorsForAdmin(): Promise<VendorListItem[]> {
  const { data, error } = await supabase.rpc('get_vendors_for_admin')
  if (error) throw error
  return (data ?? []) as VendorListItem[]
}

export async function fetchVendorStock(vendorId?: string): Promise<VendorStockLine[]> {
  const { data, error } = await supabase.rpc('get_vendor_stock_for_staff', {
    p_vendor_id: vendorId ?? null,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
  return (data ?? []) as VendorStockLine[]
}

export async function fetchVendorWallet(
  vendorId?: string,
  limit = 100
): Promise<VendorWallet> {
  const { data, error } = await supabase.rpc('get_vendor_wallet_for_staff', {
    p_vendor_id: vendorId ?? null,
    p_limit: limit,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
  return data as VendorWallet
}

export async function assignVendorStock(input: {
  vendorId: string
  productId: string
  variantId: string | null
  quantity: number
  notes?: string
}): Promise<void> {
  const { error } = await supabase.rpc('assign_vendor_stock', {
    p_vendor_id: input.vendorId,
    p_product_id: input.productId,
    p_variant_id: input.variantId,
    p_quantity: input.quantity,
    p_notes: input.notes ?? null,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
}

export async function recordVendorPayment(input: {
  vendorId: string
  amount: number
  notes?: string
}): Promise<void> {
  const { error } = await supabase.rpc('record_vendor_payment', {
    p_vendor_id: input.vendorId,
    p_amount: input.amount,
    p_notes: input.notes ?? null,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
}

export async function updateVendorCreditLimit(input: {
  vendorId: string
  creditLimit: number | null
  notes?: string
}): Promise<void> {
  const { error } = await supabase.rpc('update_vendor_credit_limit', {
    p_vendor_id: input.vendorId,
    p_credit_limit: input.creditLimit,
    p_notes: input.notes ?? null,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
}

export async function assignVendorCustomCharge(input: {
  vendorId: string
  amount: number
  description: string
}): Promise<void> {
  const { error } = await supabase.rpc('assign_vendor_custom_charge', {
    p_vendor_id: input.vendorId,
    p_amount: input.amount,
    p_description: input.description,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
}

export async function updateVendorLedgerEntry(input: {
  ledgerId: string
  description?: string
  amount?: number
}): Promise<void> {
  const { error } = await supabase.rpc('update_vendor_ledger_entry', {
    p_ledger_id: input.ledgerId,
    p_description: input.description ?? null,
    p_amount: input.amount ?? null,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
}
