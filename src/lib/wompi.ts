import { supabase, isSupabaseConfigured } from '@/lib/supabase'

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

  const { data, error } = await supabase.functions.invoke('wompi-checkout', {
    body: { orderId, customerEmail },
  })

  if (error) throw error
  if (data?.error) throw new Error(String(data.error))

  return data as WompiCheckoutParams
}
