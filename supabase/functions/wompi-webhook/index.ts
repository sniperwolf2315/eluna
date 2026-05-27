/**
 * Webhook de eventos Wompi → marca pedido como pagado.
 * Secrets: WOMPI_EVENTS_SECRET, SUPABASE_SERVICE_ROLE_KEY
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { getServiceRoleKey, orderIdFromReference } from '../_shared/wompi.ts'
import { fetchOrderForEmail, sendOrderEmail } from '../_shared/orderEmail.ts'

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function getNestedValue(obj: unknown, path: string): string {
  const parts = path.split('.')
  let current: unknown = obj
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return ''
    current = (current as Record<string, unknown>)[part]
  }
  return String(current ?? '')
}

async function verifyWompiChecksum(
  payload: {
    data?: unknown
    signature?: { checksum?: string; properties?: string[] }
    timestamp?: number
  },
  eventsSecret: string
): Promise<boolean> {
  const checksum = payload.signature?.checksum
  const properties = payload.signature?.properties
  if (!checksum || !properties?.length) return true

  let concat = ''
  for (const prop of properties) {
    concat += getNestedValue(payload.data, prop)
  }
  concat += String(payload.timestamp ?? '')
  concat += eventsSecret

  const expected = await sha256Hex(concat)
  return expected.toLowerCase() === checksum.toLowerCase()
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  const eventsSecret = Deno.env.get('WOMPI_EVENTS_SECRET')?.trim().replace(/^['"]|['"]$/g, '')
  const serviceKey = getServiceRoleKey()
  const supabaseUrl = Deno.env.get('SUPABASE_URL')

  if (!serviceKey || !supabaseUrl) {
    console.error('wompi-webhook: falta SUPABASE_SERVICE_ROLE_KEY o SUPABASE_URL')
    return new Response('Server misconfigured', { status: 500 })
  }

  let payload: {
    event?: string
    environment?: string
    data?: { transaction?: { id?: string; status?: string; reference?: string } }
    signature?: { checksum?: string; properties?: string[] }
    timestamp?: number
  }

  try {
    payload = JSON.parse(await req.text())
  } catch {
    return new Response('Invalid JSON', { status: 400 })
  }

  if (eventsSecret) {
    const valid = await verifyWompiChecksum(payload, eventsSecret)
    if (!valid) {
      console.warn('wompi-webhook: checksum inválido — revisa WOMPI_EVENTS_SECRET')
    }
  } else {
    console.warn('wompi-webhook: WOMPI_EVENTS_SECRET no configurado')
  }

  const event = payload.event
  const tx = payload.data?.transaction
  console.log('wompi-webhook', { event, status: tx?.status, reference: tx?.reference })

  if (!tx?.reference) {
    return new Response('ok', { status: 200 })
  }

  const approved = event === 'transaction.updated' && tx.status === 'APPROVED'
  if (!approved) {
    return new Response('ok', { status: 200 })
  }

  const orderId = orderIdFromReference(tx.reference)
  if (!orderId) {
    console.warn('wompi-webhook: referencia no reconocida', tx.reference)
    return new Response('ok', { status: 200 })
  }

  const supabase = createClient(supabaseUrl, serviceKey)
  const { data, error } = await supabase
    .from('orders')
    .update({
      status: 'pagado',
      payment_provider: 'wompi',
      payment_reference: tx.id ?? tx.reference,
    })
    .eq('id', orderId)
    .select('id, customer_email')
    .maybeSingle()

  if (error) {
    console.error('wompi-webhook update', error)
    return new Response('DB error', { status: 500 })
  }

  if (!data) {
    console.warn('wompi-webhook: pedido no encontrado en DB', orderId)
  } else {
    console.log('wompi-webhook: pedido marcado pagado', orderId)
    try {
      const resendApiKey = Deno.env.get('RESEND_API_KEY')?.trim()
      if (resendApiKey) {
        const fromEmail = Deno.env.get('RESEND_FROM_EMAIL')?.trim() || 'onboarding@resend.dev'
        const orderUrlBase =
          Deno.env.get('PUBLIC_SITE_URL')?.trim() ||
          Deno.env.get('WOMPI_REDIRECT_BASE')?.trim() ||
          'https://eluna-7y4.pages.dev'
        const order = await fetchOrderForEmail(supabase, orderId)
        await sendOrderEmail(order, 'order_paid', resendApiKey, fromEmail, orderUrlBase)
      }
    } catch (mailErr) {
      console.warn('wompi-webhook: no se pudo enviar correo de pago', mailErr)
    }
  }

  return new Response('ok', { status: 200 })
})
