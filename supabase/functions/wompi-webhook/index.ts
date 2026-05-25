/**
 * Webhook de eventos Wompi → marca pedido como pagado.
 * Secrets: WOMPI_EVENTS_SECRET, SUPABASE_SERVICE_ROLE_KEY
 *
 * En Wompi Dashboard → Desarrolladores → URL de eventos:
 * https://TU_REF.supabase.co/functions/v1/wompi-webhook
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function orderIdFromReference(reference: string): string | null {
  const m = /^eluna-([0-9a-f-]{36})/i.exec(reference)
  return m?.[1] ?? null
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  const eventsSecret = Deno.env.get('WOMPI_EVENTS_SECRET')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const supabaseUrl = Deno.env.get('SUPABASE_URL')

  if (!serviceKey || !supabaseUrl) {
    return new Response('Server misconfigured', { status: 500 })
  }

  const rawBody = await req.text()
  let payload: {
    event?: string
    data?: { transaction?: { id?: string; status?: string; reference?: string } }
    signature?: { checksum?: string }
    timestamp?: number
  }

  try {
    payload = JSON.parse(rawBody)
  } catch {
    return new Response('Invalid JSON', { status: 400 })
  }

  if (eventsSecret && payload.signature?.checksum) {
    const tx = payload.data?.transaction as Record<string, unknown> | undefined
    const values = tx
      ? Object.keys(tx)
          .sort()
          .map((k) => String(tx[k] ?? ''))
          .join('')
      : ''
    const concat = `${values}${payload.timestamp ?? ''}${eventsSecret}`
    const expected = await sha256Hex(concat)
    if (expected !== payload.signature.checksum) {
      console.warn('Wompi webhook: checksum no coincide; revisa WOMPI_EVENTS_SECRET')
    }
  }

  const event = payload.event
  const tx = payload.data?.transaction
  if (!tx?.reference) {
    return new Response('ok', { status: 200 })
  }

  const approved =
    event === 'transaction.updated' && tx.status === 'APPROVED'

  if (!approved) {
    return new Response('ok', { status: 200 })
  }

  const orderId = orderIdFromReference(tx.reference)
  if (!orderId) {
    return new Response('ok', { status: 200 })
  }

  const supabase = createClient(supabaseUrl, serviceKey)
  const { error } = await supabase
    .from('orders')
    .update({
      status: 'pagado',
      payment_provider: 'wompi',
      payment_reference: tx.id ?? tx.reference,
    })
    .eq('id', orderId)
    .eq('status', 'pendiente')

  if (error) {
    console.error('wompi-webhook update', error)
    return new Response('DB error', { status: 500 })
  }

  return new Response('ok', { status: 200 })
})
