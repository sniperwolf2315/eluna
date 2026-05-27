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

/** Quita espacios/comillas al pegar secrets en Supabase Dashboard */
function cleanSecret(value: string | undefined): string | undefined {
  if (!value) return value
  return value.trim().replace(/^['"]|['"]$/g, '')
}

function integritySignatureFor(
  reference: string,
  amountInCents: number,
  currency: string,
  integritySecret: string
): Promise<string> {
  // Orden Wompi: referencia + monto + moneda + secreto (sin separadores)
  const payload = `${reference}${amountInCents}${currency}${integritySecret}`
  return sha256Hex(payload)
}

function getServiceRoleKey(): string | null {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy

  const manual = cleanSecret(Deno.env.get('SERVICE_ROLE_KEY'))
  if (manual) return manual

  const secretKeys = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (!secretKeys) return null

  try {
    const parsed = JSON.parse(secretKeys) as Record<string, unknown>
    const candidates = [
      parsed.service_role,
      parsed.serviceRole,
      parsed.sb_service_role,
      parsed.service,
    ]
    for (const value of candidates) {
      if (typeof value === 'string' && value.length > 20) return value
    }
    for (const value of Object.values(parsed)) {
      if (typeof value === 'string' && value.length > 20) return value
    }
  } catch {
    // ignore malformed JSON and fallback below
  }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { orderId, customerEmail, redirectBase: clientRedirectBase } = await req.json()
    if (!orderId || !customerEmail) {
      return json({ error: 'orderId y customerEmail requeridos' }, 400)
    }

    const publicKey = cleanSecret(Deno.env.get('WOMPI_PUBLIC_KEY'))
    const integritySecret = cleanSecret(Deno.env.get('WOMPI_INTEGRITY_SECRET'))
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceKey = getServiceRoleKey()

    if (!publicKey || !integritySecret) {
      return json({ error: 'Wompi no configurado en Secrets' }, 503)
    }

    const isTestKey = publicKey.startsWith('pub_test_')
    const isProdKey = publicKey.startsWith('pub_prod_')
    if (!isTestKey && !isProdKey) {
      return json(
        {
          error:
            'WOMPI_PUBLIC_KEY inválida en Secrets. Copia la llave pública del panel Wompi (pub_test_… o pub_prod_…), sin comillas ni espacios.',
        },
        503
      )
    }
    if (isTestKey && !integritySecret.startsWith('test_integrity_')) {
      return json(
        {
          error:
            'WOMPI_INTEGRITY_SECRET debe empezar por test_integrity_ (copia el valor completo del panel Wompi en modo pruebas)',
        },
        503
      )
    }
    if (isProdKey && !integritySecret.startsWith('prod_integrity_')) {
      return json(
        {
          error:
            'WOMPI_INTEGRITY_SECRET debe empezar por prod_integrity_ para llaves de producción',
        },
        503
      )
    }
    if (!supabaseUrl || !serviceKey) {
      return json({ error: 'Supabase service key no configurada en Secrets' }, 503)
    }

    const supabase = createClient(supabaseUrl, serviceKey)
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

    const amountInCents = Math.round(parseFloat(String(order.total)) * 100)
    if (amountInCents < 1000) {
      return json({ error: 'Monto inválido para Wompi' }, 400)
    }

    const reference = `eluna-${order.id}`
    const currency = 'COP'
    const integritySignature = await integritySignatureFor(
      reference,
      amountInCents,
      currency,
      integritySecret
    )

    const redirectBase = resolveRedirectBase(
      clientRedirectBase,
      Deno.env.get('WOMPI_REDIRECT_BASE'),
      req.headers.get('origin')
    )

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

/** No usar WOMPI_REDIRECT_BASE de prod cuando el checkout es en localhost (evita mezclar bases). */
function resolveRedirectBase(
  clientRedirectBase: unknown,
  envRedirectBase: string | undefined,
  requestOrigin: string | null
): string {
  const client =
    typeof clientRedirectBase === 'string' ? clientRedirectBase.trim().replace(/\/$/, '') : ''
  const env = envRedirectBase?.trim().replace(/\/$/, '') ?? ''
  const origin = requestOrigin?.trim().replace(/\/$/, '') ?? ''

  if (client && isBlockedRedirectBase(client)) {
    return ''
  }
  if (client && !isBlockedRedirectBase(client)) return client
  if (env && !isBlockedRedirectBase(env)) return env
  if (origin && !isBlockedRedirectBase(origin)) return origin
  return ''
}

function isBlockedRedirectBase(base: string): boolean {
  try {
    const host = new URL(base).hostname.toLowerCase()
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.local') ||
      host.startsWith('192.168.') ||
      host.startsWith('10.')
    )
  } catch {
    return true
  }
}

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
