import { supabase } from '@/lib/supabase'
import { formatLineItemName } from '@/lib/variants'
import { roundCopUp } from '@/lib/format'

export type RetailPaymentMode = 'contado' | 'credito'
export type RetailSaleStatus = 'activa' | 'pagada' | 'cancelada'

export interface RetailSaleItem {
  id: string
  product_name: string
  quantity: number
  unit_price: number
  line_total: number
}

export interface RetailSale {
  id: string
  customer_id: string | null
  customer_name: string | null
  customer_phone: string | null
  customer_email: string | null
  customer_full_name: string | null
  invoice_number: string | null
  sent_email: boolean
  sent_whatsapp: boolean
  sent_at: string | null
  payment_mode: RetailPaymentMode
  status: RetailSaleStatus
  subtotal: number
  total: number
  amount_paid: number
  notes: string | null
  created_at: string
  items: RetailSaleItem[]
}

export interface RetailSaleLine {
  productId: string
  variantId: string | null
  sizeLabel: string | null
  colorLabel: string | null
  productName: string
  unitPrice: number
  quantity: number
}

export function retailPaymentLabel(mode: RetailPaymentMode): string {
  return mode === 'contado' ? 'Contado' : 'Crédito'
}

export function retailSaleStatusLabel(status: RetailSaleStatus): string {
  switch (status) {
    case 'activa':
      return 'Crédito activo'
    case 'pagada':
      return 'Pagada'
    case 'cancelada':
      return 'Cancelada'
  }
}

export async function fetchRetailSales(): Promise<RetailSale[]> {
  const { data, error } = await supabase.rpc('get_retail_sales_admin')
  if (error) throw error
  return (data ?? []) as RetailSale[]
}

export type InvoiceChannel = 'efectivo' | 'transferencia' | 'nequi' | 'tarjeta'
export type InvoiceKind = 'detal' | 'mayorista'

export async function createRetailSale(input: {
  customerId?: string | null
  customerName: string
  customerPhone: string
  customerEmail?: string
  customerAddress?: string
  paymentMode: RetailPaymentMode
  paymentChannel?: InvoiceChannel | ''
  saleKind?: InvoiceKind
  discount?: number
  shipping?: number
  amountPaid?: number | null
  notes: string
  lines: RetailSaleLine[]
}): Promise<{ id: string; invoiceNumber: string }> {
  const saleId = crypto.randomUUID()
  const pItems = input.lines.map((line) => ({
    product_id: line.productId,
    variant_id: line.variantId ?? '',
    size_label: line.sizeLabel ?? '',
    color_label: line.colorLabel ?? '',
    product_name: formatLineItemName(line.productName, line.sizeLabel, line.colorLabel),
    unit_price: roundCopUp(line.unitPrice),
    quantity: line.quantity,
  }))

  const { error } = await supabase.rpc('create_retail_sale', {
    p_sale_id: saleId,
    p_customer_id: input.customerId ?? null,
    p_customer_name: input.customerName,
    p_customer_phone: input.customerPhone,
    p_payment_mode: input.paymentMode,
    p_notes: input.notes,
    p_items: pItems,
    p_customer_email: input.customerEmail ?? null,
    p_customer_address: input.customerAddress ?? null,
    p_discount: input.discount ?? 0,
    p_shipping: input.shipping ?? 0,
    p_amount_paid: input.amountPaid ?? null,
    p_payment_channel: input.paymentChannel || null,
    p_sale_kind: input.saleKind ?? 'detal',
  })

  if (error) throw error
  const { data: saved } = await supabase
    .from('retail_sales')
    .select('invoice_number')
    .eq('id', saleId)
    .maybeSingle()
  return { id: saleId, invoiceNumber: String(saved?.invoice_number ?? '') }
}

export async function recordInvoiceDelivery(input: {
  saleId: string
  sentEmail: boolean
  sentWhatsapp: boolean
}): Promise<void> {
  const { error } = await supabase.rpc('record_invoice_delivery', {
    p_sale_id: input.saleId,
    p_sent_email: input.sentEmail,
    p_sent_whatsapp: input.sentWhatsapp,
  })
  if (error) throw error
}

export async function fetchPhysicalStock(): Promise<Map<string, number>> {
  const { data: warehouses, error } = await supabase
    .from('warehouses')
    .select('id, maps_to_store')
    .eq('is_active', true)
  if (error) throw error
  const ids = (warehouses ?? [])
    .filter((row) => !row.maps_to_store)
    .map((row) => String(row.id))
  const totals = new Map<string, number>()
  if (ids.length === 0) return totals
  const { data: rows, error: stockError } = await supabase
    .from('warehouse_stock')
    .select('product_id, variant_id, quantity')
    .in('warehouse_id', ids)
  if (stockError) throw stockError
  for (const row of rows ?? []) {
    const key = `${row.product_id}:${row.variant_id ?? ''}`
    totals.set(key, (totals.get(key) ?? 0) + Number(row.quantity ?? 0))
  }
  return totals
}
