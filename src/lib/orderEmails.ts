import { supabase, isSupabaseConfigured } from '@/lib/supabase'

export type OrderEmailType = 'order_created' | 'order_paid' | 'order_shipped' | 'order_delivered'

export async function triggerOrderEmail(
  type: OrderEmailType,
  orderId: string,
  customerEmail: string
): Promise<void> {
  if (!isSupabaseConfigured) return

  const { data, error } = await supabase.functions.invoke('send-order-email', {
    body: { type, orderId, customerEmail },
  })

  if (error) throw error
  if (data?.error) throw new Error(String(data.error))
}
