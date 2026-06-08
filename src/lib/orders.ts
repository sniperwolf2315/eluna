import { lineTotalCop, normalizeCop, roundCopUp } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { formatLineItemName } from '@/lib/variants'
import type { ShippingEstimate } from '@/lib/shipping'
import type { CartItem, CheckoutForm, Order, OrderStatus } from '@/types/database'

function orderStockErrorMessage(err: unknown): string | null {
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: string }).message)
      : String(err)
  if (msg.includes('insufficient_stock')) {
    return 'No hay stock suficiente para completar el pedido. Revisa cantidades o tallas.'
  }
  if (msg.includes('empty_order')) {
    return 'El carrito está vacío.'
  }
  return null
}

export async function createOrder(
  items: CartItem[],
  form: CheckoutForm,
  userId: string | null,
  shipping: ShippingEstimate
): Promise<string> {
  const pItems = items.map((item) => {
    const unitPrice = roundCopUp(item.price)
    const lineTotal = lineTotalCop(item.price, item.quantity)
    return {
      product_id: item.productId,
      variant_id: item.variantId ?? '',
      size_label: item.sizeLabel ?? '',
      color_label: item.colorLabel ?? '',
      product_name: formatLineItemName(item.name, item.sizeLabel, item.colorLabel),
      unit_price: unitPrice,
      quantity: item.quantity,
      line_total: lineTotal,
    }
  })
  const subtotal = pItems.reduce((sum, i) => sum + i.line_total, 0)
  const total = normalizeCop(subtotal + roundCopUp(shipping.cost))
  const orderId = crypto.randomUUID()

  const { error: rpcError } = await supabase.rpc('create_order_with_stock', {
    p_order_id: orderId,
    p_user_id: userId,
    p_customer_name: form.customerName,
    p_customer_email: form.customerEmail,
    p_customer_phone: form.customerPhone || null,
    p_shipping_address: form.shippingAddress,
    p_shipping_department: form.shippingDepartment,
    p_shipping_municipality: form.shippingMunicipality,
    p_shipping_city: form.shippingMunicipality,
    p_shipping_notes: form.shippingNotes || null,
    p_subtotal: subtotal,
    p_shipping_cost: shipping.cost,
    p_shipping_carrier: shipping.carrier,
    p_total: total,
    p_items: pItems,
  })

  if (!rpcError) return orderId

  const stockMsg = orderStockErrorMessage(rpcError)
  if (stockMsg) throw new Error(stockMsg)

  // Respaldo si aún no ejecutaste order-inventory.sql en la base
  const { error: orderError } = await supabase.from('orders').insert({
    id: orderId,
    user_id: userId,
    status: 'pendiente',
    customer_name: form.customerName,
    customer_email: form.customerEmail,
    customer_phone: form.customerPhone || null,
    shipping_address: form.shippingAddress,
    shipping_department: form.shippingDepartment,
    shipping_municipality: form.shippingMunicipality,
    shipping_city: form.shippingMunicipality,
    shipping_notes: form.shippingNotes || null,
    subtotal,
    shipping_cost: shipping.cost,
    shipping_carrier: shipping.carrier,
    total,
  })

  if (orderError) throw orderError

  const orderItems = pItems.map((item) => ({
    order_id: orderId,
    product_id: item.product_id,
    variant_id: item.variant_id || null,
    size_label: item.size_label,
    color_label: item.color_label,
    product_name: item.product_name,
    unit_price: item.unit_price,
    quantity: item.quantity,
    line_total: item.line_total,
  }))

  const { error: itemsError } = await supabase.from('order_items').insert(orderItems)
  if (itemsError) throw itemsError

  return orderId
}

export async function fetchOrderById(
  id: string,
  customerEmail?: string
): Promise<Order | null> {
  if (customerEmail) {
    const { data: orderRows, error: orderError } = await supabase.rpc(
      'get_order_for_customer',
      { p_order_id: id, p_email: customerEmail }
    )
    if (orderError) throw orderError
    const order = orderRows?.[0]
    if (!order) return null

    const { data: items, error: itemsError } = await supabase.rpc(
      'get_order_items_for_customer',
      { p_order_id: id, p_email: customerEmail }
    )
    if (itemsError) throw itemsError

    return { ...order, order_items: items ?? [] } as Order
  }

  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items (*)')
    .eq('id', id)
    .maybeSingle()

  if (error) throw error
  return data as Order | null
}

function parseOrdersRpcData(data: unknown): Order[] | null {
  if (data == null) return []
  if (Array.isArray(data)) return data as Order[]
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data) as unknown
      return Array.isArray(parsed) ? (parsed as Order[]) : null
    } catch {
      return null
    }
  }
  return null
}

export async function fetchAllOrders(): Promise<Order[]> {
  const { data: rpcData, error: rpcError } = await supabase.rpc('get_orders_for_admin')

  if (rpcError) {
    const msg = rpcError.message?.toLowerCase() ?? ''
    if (msg.includes('forbidden')) {
      throw new Error(
        'Tu usuario no tiene permisos de admin en la base de datos. Ejecuta supabase/make-admin.sql con tu correo y vuelve a iniciar sesión.'
      )
    }
  } else {
    const parsed = parseOrdersRpcData(rpcData)
    if (parsed) return parsed
  }

  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items (*)')
    .order('created_at', { ascending: false })

  if (error) throw error
  return (data ?? []) as Order[]
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus
): Promise<void> {
  const { error } = await supabase
    .from('orders')
    .update({ status })
    .eq('id', orderId)

  if (error) throw error
}
