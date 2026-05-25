/**
 * Genera firma de integridad Wompi para Checkout Web.
 * Secrets: WOMPI_PUBLIC_KEY, WOMPI_INTEGRITY_SECRET
 * Opcional: WOMPI_REDIRECT_BASE (ej. https://tu-dominio.com)
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { orderId, customerEmail } = await req.json()
    if (!orderId || !customerEmail) {
      return json({ error: 'orderId y customerEmail requeridos' }, 400)
    }

    const publicKey = Deno.env.get('WOMPI_PUBLIC_KEY')
    const integritySecret = Deno.env.get('WOMPI_INTEGRITY_SECRET')
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

    if (!publicKey || !integritySecret) {
      return json({ error: 'Wompi no configurado en Secrets' }, 503)
    }

    const supabase = createClient(supabaseUrl!, serviceKey!)
    const { data: order, error } = await supabase
      .from('orders')
      .select('id, total, customer_email, customer_name, customer_phone, status')
      .eq('id', orderId)
      .maybeSingle()

    if (error || !order) {
      return json({ error: 'Pedido no encontrado' }, 404)
    }

    if (order.customer_email.toLowerCase().trim() !== customerEmail.toLowerCase().trim()) {
      return json({ error: 'Email no coincide con el pedido' }, 403)
    }

    if (order.status === 'pagado') {
      return json({ error: 'Este pedido ya está pagado' }, 409)
    }

    const amountInCents = Math.round(Number(order.total) * 100)
    if (amountInCents < 1000) {
      return json({ error: 'Monto inválido para Wompi' }, 400)
    }

    const reference = `eluna-${order.id}`
    const currency = 'COP'
    const integritySignature = await sha256Hex(
      `${reference}${amountInCents}${currency}${integritySecret}`
    )

    const redirectBase =
      Deno.env.get('WOMPI_REDIRECT_BASE')?.replace(/\/$/, '') ||
      req.headers.get('origin')?.replace(/\/$/, '') ||
      ''

    const redirectUrl = redirectBase
      ? `${redirectBase}/pedido/${order.id}?email=${encodeURIComponent(order.customer_email)}&pago=wompi`
      : ''

    await supabase
      .from('orders')
      .update({ payment_provider: 'wompi', payment_reference: reference })
      .eq('id', order.id)

    return json({
      publicKey,
      currency,
      amountInCents,
      reference,
      integritySignature,
      redirectUrl,
      customerEmail: order.customer_email,
      customerName: order.customer_name,
      customerPhone: order.customer_phone ?? undefined,
    })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
