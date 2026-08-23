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

export type VendorStockSource = 'store' | 'vendor'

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
  stock_source: VendorStockSource
}

export interface VendorCatalogLine {
  product_id: string
  variant_id: string | null
  size_label: string
  color_label: string
  product_name: string
  product_slug: string
  unit_cost: number
  suggested_price?: number
  sale_price?: number | null
  catalog_access?: boolean
  store_quantity: number
  vendor_quantity: number
  pending_delivery_quantity: number
  image_url: string | null
}

export type VendorDeliveryStatus = 'pendiente' | 'entregado' | 'cancelado'

export interface VendorPhysicalDelivery {
  id: string
  vendor_id: string
  vendor_name: string
  vendor_sale_id: string
  product_id: string
  variant_id: string | null
  quantity: number
  unit_cost: number
  status: VendorDeliveryStatus
  notes: string | null
  created_at: string
  delivered_at: string | null
  product_name: string
  size_label: string
  color_label: string
  customer_name: string | null
  customer_phone: string | null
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
  stockSource: VendorStockSource
}

function vendorSaleErrorMessage(err: unknown): string | null {
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: string }).message)
      : String(err)
  if (msg.includes('insufficient_vendor_stock')) {
    return 'No tienes suficiente inventario físico asignado para este artículo.'
  }
  if (msg.includes('insufficient_stock')) {
    return 'No hay stock suficiente en el catálogo para este artículo.'
  }
  if (msg.includes('empty_sale')) {
    return 'Agrega al menos un producto.'
  }
  if (msg.includes('catalog_not_enabled')) {
    return 'Este catálogo no está habilitado para tu usuario. Pídele al administrador que te asigne la bodega.'
  }
  if (msg.includes('forbidden')) {
    return 'No tienes permiso para esta acción.'
  }
  if (msg.includes('invalid_status')) {
    return 'Solo se pueden confirmar o cancelar ventas en estado apartado.'
  }
  if (msg.includes('invalid_delivery_status')) {
    return 'Esta entrega ya fue procesada.'
  }
  if (msg.includes('delivery_not_found')) {
    return 'Entrega no encontrada.'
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

export function stockSourceLabel(source: VendorStockSource): string {
  return source === 'store' ? 'Catálogo' : 'Inventario'
}

export function deliveryStatusLabel(status: VendorDeliveryStatus): string {
  switch (status) {
    case 'pendiente':
      return 'Pendiente de entrega'
    case 'entregado':
      return 'Entregado'
    case 'cancelado':
      return 'Cancelado'
  }
}

export async function fetchVendorCatalogInventory(
  vendorId?: string
): Promise<VendorCatalogLine[]> {
  const { data, error } = await supabase.rpc('get_vendor_catalog_inventory', {
    p_vendor_id: vendorId ?? null,
  })
  if (error) throw error
  return (data ?? []) as VendorCatalogLine[]
}

export async function fetchVendorPhysicalDeliveries(
  vendorId?: string,
  status: VendorDeliveryStatus | null = 'pendiente'
): Promise<VendorPhysicalDelivery[]> {
  const { data, error } = await supabase.rpc('get_vendor_physical_deliveries', {
    p_vendor_id: vendorId ?? null,
    p_status: status,
  })
  if (error) throw new Error(vendorSaleErrorMessage(error) ?? error.message)
  return (data ?? []) as VendorPhysicalDelivery[]
}

export async function deliverVendorPhysicalStock(
  deliveryId: string,
  notes?: string
): Promise<void> {
  const { error } = await supabase.rpc('deliver_vendor_physical_stock', {
    p_delivery_id: deliveryId,
    p_notes: notes ?? null,
  })
  if (error) throw new Error(vendorSaleErrorMessage(error) ?? error.message)
}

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
    stock_source: line.stockSource,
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
