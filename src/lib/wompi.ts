import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { formatEdgeFunctionError } from '@/lib/supabaseError'

export interface WompiCheckoutParams {
  publicKey: string
  currency: 'COP'
  amountInCents: number
  reference: string
  integritySignature: string
  redirectUrl: string
  customerEmail: string
  customerName?: string
  customerPhone?: string
}

export async function fetchWompiCheckout(
  orderId: string,
  customerEmail: string
): Promise<WompiCheckoutParams> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase no configurado')
  }

  const redirectBase =
    typeof window !== 'undefined' ? window.location.origin.replace(/\/$/, '') : ''

  const { data, error } = await supabase.functions.invoke('wompi-checkout', {
    body: { orderId, customerEmail, redirectBase },
  })

  if (error) throw new Error(await formatEdgeFunctionError(error))
  if (data?.error) throw new Error(String(data.error))

  const raw = data as Record<string, unknown>
  const publicKey = String(raw.publicKey ?? raw.public_key ?? '').trim()

  if (!publicKey.startsWith('pub_test_') && !publicKey.startsWith('pub_prod_')) {
    throw new Error(
      'WOMPI_PUBLIC_KEY inválida en Supabase (Edge Functions → Secrets). Debe ser la llave pública pub_test_… o pub_prod_… del panel Wompi, igual que en tu .env (sin comillas).'
    )
  }

  return {
    publicKey,
    currency: 'COP',
    amountInCents: Number(raw.amountInCents ?? raw.amount_in_cents ?? 0),
    reference: String(raw.reference ?? ''),
    integritySignature: String(raw.integritySignature ?? raw.integrity_signature ?? ''),
    redirectUrl: String(raw.redirectUrl ?? raw.redirect_url ?? ''),
    customerEmail: String(raw.customerEmail ?? raw.customer_email ?? customerEmail),
    customerName: raw.customerName ? String(raw.customerName) : undefined,
    customerPhone: raw.customerPhone ? String(raw.customerPhone) : undefined,
  }
}

export interface WompiSyncResult {
  status?: string
  updated?: boolean
  alreadyPaid?: boolean
  message?: string
  error?: string
}

/** Consulta Wompi y marca el pedido pagado si la transacción está APPROVED. */
export async function syncWompiOrderPayment(
  orderId: string,
  customerEmail: string,
  wompiTransactionId: string
): Promise<WompiSyncResult> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase no configurado')
  }

  const { data, error } = await supabase.functions.invoke('wompi-sync-order', {
    body: { orderId, customerEmail, wompiTransactionId },
  })

  if (error) throw error
  return (data ?? {}) as WompiSyncResult
}
