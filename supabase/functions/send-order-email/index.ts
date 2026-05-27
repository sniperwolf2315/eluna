import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { requireAdmin, corsHeaders, jsonResponse } from '../_shared/adminAuth.ts'
import { getServiceRoleKey } from '../_shared/wompi.ts'
import {
  fetchOrderForEmail,
  sendOrderEmail,
  type EmailType,
} from '../_shared/orderEmail.ts'

const PUBLIC_TYPES: EmailType[] = ['order_created']

function getEmailConfig() {
  const resendApiKey = Deno.env.get('RESEND_API_KEY')?.trim()
  const fromEmail = Deno.env.get('RESEND_FROM_EMAIL')?.trim() || 'onboarding@resend.dev'
  const orderUrlBase =
    Deno.env.get('PUBLIC_SITE_URL')?.trim() ||
    Deno.env.get('WOMPI_REDIRECT_BASE')?.trim() ||
    'https://eluna-7y4.pages.dev'
  if (!resendApiKey) throw new Error('Falta RESEND_API_KEY')
  return { resendApiKey, fromEmail, orderUrlBase }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'Metodo no permitido' }, 405)

  try {
    const body = (await req.json()) as {
      type?: EmailType
      orderId?: string
      customerEmail?: string
    }
    const type = body.type
    const orderId = String(body.orderId ?? '')
    const customerEmail = String(body.customerEmail ?? '').trim().toLowerCase()

    if (!type || !['order_created', 'order_paid', 'order_shipped', 'order_delivered'].includes(type)) {
      return jsonResponse({ error: 'Tipo invalido' }, 400)
    }
    if (!orderId) return jsonResponse({ error: 'orderId es requerido' }, 400)

    const serviceKey = getServiceRoleKey()
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    if (!serviceKey || !supabaseUrl) {
      return jsonResponse({ error: 'Servidor mal configurado' }, 500)
    }

    if (!PUBLIC_TYPES.includes(type)) {
      await requireAdmin(req)
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const order = await fetchOrderForEmail(adminClient, orderId)

    if (type === 'order_created') {
      if (!customerEmail) return jsonResponse({ error: 'customerEmail es requerido' }, 400)
      if (order.customer_email.trim().toLowerCase() !== customerEmail) {
        return jsonResponse({ error: 'El correo no coincide con el pedido' }, 403)
      }
    }

    const { resendApiKey, fromEmail, orderUrlBase } = getEmailConfig()
    await sendOrderEmail(order, type, resendApiKey, fromEmail, orderUrlBase)
    return jsonResponse({ ok: true })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('send-order-email:', msg)
    return jsonResponse({ error: msg }, 400)
  }
})
