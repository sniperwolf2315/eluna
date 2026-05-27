import { type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'

export type EmailType = 'order_created' | 'order_paid' | 'order_shipped' | 'order_delivered'

type OrderRow = {
  id: string
  customer_name: string
  customer_email: string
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
      'id, customer_name, customer_email, shipping_address, shipping_department, shipping_municipality, shipping_city, shipping_notes, subtotal, shipping_cost, total, created_at, order_items(product_name, quantity, unit_price, line_total)'
    )
    .eq('id', orderId)
    .maybeSingle()

  if (error || !data) throw new Error('Pedido no encontrado')
  return data as OrderRow
}

function formatCop(value: number): string {
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP' }).format(value)
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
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
  const itemsHtml = order.order_items
    .map(
      (item) =>
        `<tr><td style="padding:6px 0;">${escapeHtml(item.product_name)} x ${item.quantity}</td><td style="padding:6px 0; text-align:right;">${formatCop(item.line_total)}</td></tr>`
    )
    .join('')

  const html = `
  <div style="font-family:Segoe UI, Arial, sans-serif; max-width:640px; margin:0 auto; color:#1a1625;">
    <h2 style="margin:0 0 8px;">${copy.title}</h2>
    <p style="margin:0 0 16px; color:#4d4960;">Hola ${escapeHtml(order.customer_name)}, ${copy.lead}</p>
    <div style="background:#f7f4ff; border:1px solid #e6dffc; border-radius:12px; padding:14px; margin-bottom:16px;">
      <p style="margin:0 0 4px;"><strong>Pedido:</strong> ${order.id}</p>
      <p style="margin:0;"><strong>Fecha:</strong> ${new Date(order.created_at).toLocaleDateString('es-CO')}</p>
    </div>
    <table width="100%" style="border-collapse:collapse; margin-bottom:12px;">
      ${itemsHtml}
    </table>
    <hr style="border:none; border-top:1px solid #ece7fa; margin:10px 0;" />
    <p style="margin:4px 0;"><strong>Subtotal:</strong> ${formatCop(order.subtotal)}</p>
    <p style="margin:4px 0;"><strong>Envio:</strong> ${formatCop(order.shipping_cost)}</p>
    <p style="margin:6px 0 0;"><strong>Total:</strong> ${formatCop(order.total)}</p>
    <p style="margin:16px 0 4px;"><strong>Direccion:</strong> ${escapeHtml(order.shipping_address)}</p>
    <p style="margin:0 0 4px;"><strong>Ciudad:</strong> ${escapeHtml(location)}</p>
    ${order.shipping_notes ? `<p style="margin:0 0 12px;"><strong>Notas:</strong> ${escapeHtml(order.shipping_notes)}</p>` : ''}
    <a href="${orderUrl}" style="display:inline-block; margin-top:8px; background:#5b4fc7; color:#fff; text-decoration:none; padding:10px 14px; border-radius:10px;">Ver estado del pedido</a>
  </div>
  `

  const text = `${copy.title}

Hola ${order.customer_name},
${copy.lead}

Pedido: ${order.id}
Fecha: ${new Date(order.created_at).toLocaleDateString('es-CO')}
Total: ${formatCop(order.total)}
Entrega: ${order.shipping_address}, ${location}

Revisa tu pedido aqui: ${orderUrl}
`

  return { subject: copy.subject, html, text }
}

export async function sendOrderEmail(
  order: OrderRow,
  type: EmailType,
  resendApiKey: string,
  fromEmail: string,
  orderUrlBase: string
): Promise<void> {
  const payload = buildOrderEmail(order, type, orderUrlBase)
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [order.customer_email],
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    }),
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Resend ${res.status}: ${body}`)
  }
}
