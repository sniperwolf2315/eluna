/**
 * Confirma pago consultando la transacción en Wompi (fallback si el webhook no llegó).
 * Body: { orderId, customerEmail, wompiTransactionId }
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import {
  cleanSecret,
  fetchWompiTransaction,
  getServiceRoleKey,
  orderIdFromReference,
  wompiApiBase,
} from '../_shared/wompi.ts'
import { fetchOrderForEmail, sendOrderEmail } from '../_shared/orderEmail.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { orderId, customerEmail, wompiTransactionId } = await req.json()
    if (!orderId || !customerEmail || !wompiTransactionId) {
      return json(
        {
          error:
            'orderId, customerEmail y wompiTransactionId requeridos (id de transacción en la URL de retorno de Wompi)',
        },
        400
      )
    }

    const publicKey = cleanSecret(Deno.env.get('WOMPI_PUBLIC_KEY'))
    const serviceKey = getServiceRoleKey()
    const supabaseUrl = Deno.env.get('SUPABASE_URL')

    if (!publicKey || !serviceKey || !supabaseUrl) {
      return json({ error: 'Wompi o Supabase no configurado en Secrets' }, 503)
    }

    const supabase = createClient(supabaseUrl, serviceKey)
    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, status, customer_email, total')
      .eq('id', orderId)
      .maybeSingle()

    if (orderError || !order) {
      return json({ error: 'Pedido no encontrado' }, 404)
    }

    if (order.customer_email.toLowerCase().trim() !== customerEmail.toLowerCase().trim()) {
      return json({ error: 'Email no coincide con el pedido' }, 403)
    }

    if (order.status === 'pagado') {
      return json({ status: 'pagado', updated: false, alreadyPaid: true })
    }

    const expectedReference = `eluna-${order.id}`
    const tx = await fetchWompiTransaction(
      wompiApiBase(publicKey),
      publicKey,
      String(wompiTransactionId)
    )

    if (!tx?.reference) {
      return json({ error: 'Transacción no encontrada en Wompi' }, 404)
    }

    const refOrderId = orderIdFromReference(tx.reference)
    if (refOrderId !== order.id) {
      return json({ error: 'La transacción no corresponde a este pedido' }, 403)
    }

    if (tx.status !== 'APPROVED') {
      return json({
        status: tx.status ?? 'UNKNOWN',
        updated: false,
        message: 'El pago aún no está aprobado en Wompi',
      })
    }

    const expectedCents = Math.round(parseFloat(String(order.total)) * 100)
    if (tx.amount_in_cents != null && tx.amount_in_cents !== expectedCents) {
      console.warn('wompi-sync-order: monto distinto', {
        expectedCents,
        got: tx.amount_in_cents,
      })
    }

    const { error: updateError } = await supabase
      .from('orders')
      .update({
        status: 'pagado',
        payment_provider: 'wompi',
        payment_reference: tx.id ?? tx.reference,
      })
      .eq('id', order.id)

    if (updateError) {
      console.error('wompi-sync-order update', updateError)
      return json({ error: 'No se pudo actualizar el pedido' }, 500)
    }

    try {
      const resendApiKey = Deno.env.get('RESEND_API_KEY')?.trim()
      if (resendApiKey) {
        const fromEmail = Deno.env.get('RESEND_FROM_EMAIL')?.trim() || 'onboarding@resend.dev'
        const orderUrlBase =
          Deno.env.get('PUBLIC_SITE_URL')?.trim() ||
          Deno.env.get('WOMPI_REDIRECT_BASE')?.trim() ||
          'https://eluna-7y4.pages.dev'
        const fullOrder = await fetchOrderForEmail(supabase, order.id)
        await sendOrderEmail(fullOrder, 'order_paid', resendApiKey, fromEmail, orderUrlBase)
      }
    } catch (mailErr) {
      console.warn('wompi-sync-order: no se pudo enviar correo de pago', mailErr)
    }

    return json({ status: 'APPROVED', updated: true })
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
