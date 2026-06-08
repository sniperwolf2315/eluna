import { supabase } from '@/lib/supabase'

export interface StoreCustomer {
  id: string
  name: string
  phone: string | null
  email: string | null
  notes: string | null
  is_active: boolean
  created_at: string
  balance_owed: number
  credit_limit: number | null
}

export async function fetchStoreCustomers(): Promise<StoreCustomer[]> {
  const { data, error } = await supabase.rpc('get_store_customers_admin')
  if (error) throw error
  return (data ?? []) as StoreCustomer[]
}

export async function recordCustomerPayment(input: {
  customerId: string
  amount: number
  notes?: string
  retailSaleId?: string
}): Promise<void> {
  const { error } = await supabase.rpc('record_customer_payment', {
    p_customer_id: input.customerId,
    p_amount: input.amount,
    p_notes: input.notes ?? null,
    p_retail_sale_id: input.retailSaleId ?? null,
  })
  if (error) throw error
}
