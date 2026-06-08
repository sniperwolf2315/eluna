import { supabase } from '@/lib/supabase'
import { formatLineItemName } from '@/lib/variants'
import type { Product } from '@/types/database'

const vendorProductSelect = `
  *,
  product_images ( * ),
  product_variants ( * ),
  categories ( * )
`

export type VendorSaleStatus = 'apartado' | 'confirmado' | 'cancelado'

export interface VendorSaleItem {
  id: string
  product_id: string | null
  variant_id: string | null
  size_label: string | null
  color_label: string | null
  product_name: string
  unit_price: number
  retail_price: number
  quantity: number
  line_total: number
}

export interface VendorSale {
  id: string
  vendor_id: string
  vendor_name: string | null
  status: VendorSaleStatus
  customer_name: string | null
  customer_phone: string | null
  notes: string | null
  subtotal: number
  total: number
  confirmed_by: string | null
  confirmed_at: string | null
  inventory_applied: boolean
  created_at: string
  updated_at: string
  items: VendorSaleItem[]
}

export interface VendorApartadoLine {
  productId: string
  variantId: string | null
  sizeLabel: string | null
  colorLabel: string | null
  productName: string
  quantity: number
}

function vendorSaleErrorMessage(err: unknown): string | null {
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: string }).message)
      : String(err)
  if (msg.includes('insufficient_vendor_stock') || msg.includes('insufficient_stock')) {
    return 'No tienes unidades asignadas suficientes para apartar este artículo.'
  }
  if (msg.includes('empty_sale')) {
    return 'Agrega al menos un producto.'
  }
  if (msg.includes('forbidden')) {
    return 'No tienes permiso para esta acción.'
  }
  if (msg.includes('invalid_status')) {
    return 'Solo se pueden confirmar o cancelar ventas en estado apartado.'
  }
  return null
}

export function getVendorUnitPrice(product: Product): number {
  const vendor = product.vendor_price
  if (vendor != null && vendor >= 0) return Number(vendor)
  return Number(product.price)
}

/** @deprecated Usar fetchVendorStock desde vendorWallet */
export async function fetchVendorInventory(): Promise<Product[]> {
  const { data, error } = await supabase
    .from('products')
    .select(vendorProductSelect)
    .eq('is_active', true)
    .order('created_at', { ascending: false })

  if (error) throw error
  return (data ?? []) as Product[]
}

export { fetchVendorStock, type VendorStockLine } from '@/lib/vendorWallet'

export async function fetchVendorSales(): Promise<VendorSale[]> {
  const { data, error } = await supabase.rpc('get_vendor_sales_for_staff')
  if (error) throw error
  return (data ?? []) as VendorSale[]
}

export async function createVendorApartado(
  lines: VendorApartadoLine[],
  customer: { name: string; phone: string; notes: string }
): Promise<string> {
  const saleId = crypto.randomUUID()
  const pItems = lines.map((line) => ({
    product_id: line.productId,
    variant_id: line.variantId ?? '',
    size_label: line.sizeLabel ?? '',
    color_label: line.colorLabel ?? '',
    product_name: formatLineItemName(line.productName, line.sizeLabel, line.colorLabel),
    quantity: line.quantity,
  }))

  const { error } = await supabase.rpc('create_vendor_sale_apartado', {
    p_sale_id: saleId,
    p_customer_name: customer.name,
    p_customer_phone: customer.phone,
    p_notes: customer.notes,
    p_items: pItems,
  })

  if (error) {
    throw new Error(vendorSaleErrorMessage(error) ?? error.message)
  }

  return saleId
}

export async function confirmVendorSale(saleId: string): Promise<void> {
  const { error } = await supabase.rpc('confirm_vendor_sale', { p_sale_id: saleId })
  if (error) {
    throw new Error(vendorSaleErrorMessage(error) ?? error.message)
  }
}

export async function cancelVendorSale(saleId: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_vendor_sale', { p_sale_id: saleId })
  if (error) {
    throw new Error(vendorSaleErrorMessage(error) ?? error.message)
  }
}

export function vendorSaleStatusLabel(status: VendorSaleStatus): string {
  switch (status) {
    case 'apartado':
      return 'Apartado'
    case 'confirmado':
      return 'Confirmado'
    case 'cancelado':
      return 'Cancelado'
  }
}
