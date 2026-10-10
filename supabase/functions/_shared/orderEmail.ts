import { type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { sendAppEmail } from './mailer.ts'
import { fetchCompanyNotifyEmails } from './resendMail.ts'
import { invoiceFolio, renderElunaInvoice } from './elunaInvoice.ts'

export type EmailType = 'order_created' | 'order_paid' | 'order_shipped' | 'order_delivered'

type OrderRow = {
  id: string
  customer_name: string
  customer_email: string
  customer_phone: string | null
  shipping_address: string
  shipping_department: string | null
  shipping_municipality: string | null
  shipping_city: string
  shipping_notes: string | null
  subtotal: number
  shipping_cost: number
  total: number
  created_at: string
  order_items: Array<{
    product_name: string
    quantity: number
    unit_price: number
    line_total: number
  }>
}

export async function fetchOrderForEmail(
  adminClient: SupabaseClient,
  orderId: string
): Promise<OrderRow> {
  const { data, error } = await adminClient
    .from('orders')
    .select(
      'id, customer_name, customer_email, customer_phone, shipping_address, shipping_department, shipping_municipality, shipping_city, shipping_notes, subtotal, shipping_cost, total, created_at, order_items(product_name, quantity, unit_price, line_total)'
    )
    .eq('id', orderId)
    .maybeSingle()

  if (error || !data) throw new Error('Pedido no encontrado')
  return data as OrderRow
}

function statusCopy(type: EmailType) {
  if (type === 'order_created') {
    return {
      subject: 'Confirmamos tu pedido en Eluna',
      title: 'Tu pedido fue recibido',
      lead: 'Gracias por comprar en Eluna. Ya recibimos tu pedido y estamos procesandolo.',
    }
  }
  if (type === 'order_paid') {
    return {
      subject: 'Pago confirmado - Eluna',
      title: 'Pago confirmado',
      lead: 'Tu pago fue aprobado y ya estamos preparando tu pedido.',
    }
  }
  if (type === 'order_shipped') {
    return {
      subject: 'Tu pedido fue enviado - Eluna',
      title: 'Pedido enviado',
      lead: 'Tu pedido ya va en camino. Te avisaremos cuando este entregado.',
    }
  }
  return {
    subject: 'Tu pedido fue entregado - Eluna',
    title: 'Pedido entregado',
    lead: 'Tu pedido figura como entregado. Gracias por confiar en Eluna.',
  }
}

export function buildOrderEmail(order: OrderRow, type: EmailType, orderUrlBase: string) {
  const copy = statusCopy(type)
  const municipality = order.shipping_municipality ?? order.shipping_city
  const location = order.shipping_department
    ? `${municipality}, ${order.shipping_department}`
    : municipality
  const orderUrl = `${orderUrlBase.replace(/\/$/, '')}/pedido/${order.id}?email=${encodeURIComponent(order.customer_email)}`
  const paid = type !== 'order_created'
  const rendered = renderElunaInvoice({
    folio: invoiceFolio(order.id),
    dateLabel: new Date(order.created_at).toLocaleDateString('es-CO'),
    customerName: order.customer_name,
    customerPhone: order.customer_phone ?? '',
    address: `${order.shipping_address}, ${location}`,
    saleKind: 'detal',
    items: order.order_items.map((item) => ({
      name: item.product_name,
      quantity: item.quantity,
      unitPrice: item.unit_price,
      lineTotal: item.line_total,
    })),
    notes: [copy.lead, order.shipping_notes].filter(Boolean).join(' '),
    subtotal: Number(order.subtotal),
    discount: 0,
    shipping: Number(order.shipping_cost),
    total: Number(order.total),
    payment: null,
    amountPaid: paid ? Number(order.total) : 0,
    remaining: paid ? 0 : Number(order.total),
    extraHtml: `<p style="margin:8px 0 0;"><a href="${orderUrl}" style="color:#6d4e9a;">Ver estado del pedido</a></p>`,
  })
  const html = rendered.html
  const text = `${copy.title}\n${copy.lead}\n\n${rendered.text}\n${orderUrl}\n`

  return { subject: copy.subject, html, text }
}

export async function sendOrderEmail(
  adminClient: SupabaseClient,
  order: OrderRow,
  type: EmailType,
  orderUrlBase: string
): Promise<void> {
  const payload = buildOrderEmail(order, type, orderUrlBase)
  const notify = await fetchCompanyNotifyEmails(adminClient)
  await sendAppEmail(adminClient, {
    to: [order.customer_email],
    cc: notify,
    subject: payload.subject,
    html: payload.html,
    text: payload.text,
  })
}
