import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { formatEdgeFunctionError } from '@/lib/supabaseError'

export type SaleEmailSource = 'retail' | 'vendor'
export type InventoryNoticeKind = 'entrega' | 'devolucion'

async function invokeAccountEmail(body: Record<string, unknown>): Promise<string | null> {
  if (!isSupabaseConfigured) return null
  try {
    const { data, error } = await supabase.functions.invoke('send-account-email', { body })
    if (error) throw error
    if (data?.error) throw new Error(String(data.error))
    return null
  } catch (err) {
    const msg = await formatEdgeFunctionError(err)
    console.warn('send-account-email', msg)
    return msg
  }
}

export async function sendSaleInvoiceEmail(
  source: SaleEmailSource,
  saleId: string
): Promise<string | null> {
  return invokeAccountEmail({ type: 'sale_invoice', source, saleId })
}

export async function sendVendorStatementEmail(input: {
  vendorId: string
  paymentAmount: number
  paymentNotes?: string
}): Promise<string | null> {
  return invokeAccountEmail({
    type: 'vendor_statement',
    vendorId: input.vendorId,
    paymentAmount: input.paymentAmount,
    paymentNotes: input.paymentNotes ?? null,
  })
}

export async function sendVendorInventoryEmail(input: {
  kind: InventoryNoticeKind
  vendorId: string
  productId: string
  variantId?: string | null
  quantity: number
  notes?: string
}): Promise<string | null> {
  return invokeAccountEmail({
    type: 'inventory_notice',
    kind: input.kind,
    vendorId: input.vendorId,
    productId: input.productId,
    variantId: input.variantId ?? null,
    quantity: input.quantity,
    notes: input.notes ?? null,
  })
}

export function emailResultNote(error: string | null, okText: string): string {
  if (!error) return okText
  return `${okText} El correo no se pudo enviar (${error}).`
}
