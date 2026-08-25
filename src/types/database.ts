export type OrderStatus =
  | 'pendiente'
  | 'pagado'
  | 'enviado'
  | 'entregado'
  | 'cancelado'

export interface Category {
  id: string
  name: string
  slug: string
  description: string | null
  parent_id: string | null
  sort_order: number
  created_at: string
}

export interface Supplier {
  id: string
  name: string
  city: string
  phone: string | null
  email: string | null
  notes: string | null
  is_active: boolean
  created_at: string
}

export type SizeScheme = 'none' | 'nino' | 'adulto'
export type DispatchMode = 'store' | 'supplier'

export interface ProductVariant {
  id: string
  product_id: string
  size_label: string
  color_label: string
  stock: number
  sort_order: number
  created_at: string
}

export interface Product {
  id: string
  category_id: string | null
  name: string
  slug: string
  description: string | null
  price: number
  sale_price?: number | null
  cost_price?: number | null
  vendor_price?: number | null
  stock: number
  size_scheme: SizeScheme
  use_colors?: boolean
  color_options?: string[]
  dispatch_mode: DispatchMode
  origin_city: string | null
  supplier_id: string | null
  is_active: boolean
  /** Si es false, no aparece en la web de Eluna (sí en catálogo interno / bodegas). */
  listed_in_store?: boolean
  created_at: string
  updated_at: string
  novelty_at?: string
  product_images?: ProductImage[]
  product_variants?: ProductVariant[]
  categories?: Category | null
  suppliers?: Supplier | null
}

export interface ProductImage {
  id: string
  product_id: string
  url: string
  alt_text: string | null
  sort_order: number
  is_primary: boolean
  created_at: string
}

export interface Profile {
  id: string
  full_name: string | null
  phone: string | null
  is_admin: boolean
  is_vendor?: boolean
  created_at: string
}

export interface Order {
  id: string
  user_id: string | null
  status: OrderStatus
  customer_name: string
  customer_email: string
  customer_phone: string | null
  shipping_address: string
  shipping_department?: string
  shipping_municipality?: string
  shipping_city: string
  shipping_notes: string | null
  subtotal: number
  shipping_cost?: number
  total: number
  shipping_carrier?: string | null
  payment_reference: string | null
  payment_provider: string | null
  inventory_applied?: boolean
  created_at: string
  updated_at: string
  order_items?: OrderItem[]
}

export interface OrderItem {
  id: string
  order_id: string
  product_id: string | null
  variant_id: string | null
  size_label: string | null
  color_label?: string | null
  product_name: string
  unit_price: number
  quantity: number
  line_total: number
}

export interface CartItem {
  lineId: string
  productId: string
  variantId: string | null
  sizeLabel: string | null
  colorLabel: string | null
  dispatchMode: DispatchMode
  name: string
  slug: string
  price: number
  imageUrl: string | null
  quantity: number
  stock: number
}

export interface ShippingCartLine {
  dispatchMode: DispatchMode
  quantity: number
  price: number
}

export function buildCartLineId(productId: string, variantId: string | null): string {
  return variantId ? `${productId}:${variantId}` : productId
}

export interface CheckoutForm {
  customerName: string
  customerEmail: string
  customerPhone: string
  shippingAddress: string
  shippingDepartment: string
  shippingMunicipality: string
  shippingNotes: string
}
