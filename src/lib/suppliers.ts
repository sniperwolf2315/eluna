import { supabase } from '@/lib/supabase'
import type { Supplier } from '@/types/database'

export async function fetchSuppliers(activeOnly = false): Promise<Supplier[]> {
  let query = supabase.from('suppliers').select('*').order('name')

  if (activeOnly) {
    query = query.eq('is_active', true)
  }

  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as Supplier[]
}

export interface SupplierInput {
  name: string
  city: string
  phone: string
  email: string
  notes: string
  isActive: boolean
}

export async function createSupplier(input: SupplierInput): Promise<Supplier> {
  const { data, error } = await supabase
    .from('suppliers')
    .insert({
      name: input.name.trim(),
      city: input.city,
      phone: input.phone.trim() || null,
      email: input.email.trim() || null,
      notes: input.notes.trim() || null,
      is_active: input.isActive,
    })
    .select('*')
    .single()

  if (error) throw error
  return data as Supplier
}

export async function updateSupplier(
  id: string,
  input: Partial<SupplierInput>
): Promise<void> {
  const payload: Record<string, unknown> = {}
  if (input.name !== undefined) payload.name = input.name.trim()
  if (input.city !== undefined) payload.city = input.city
  if (input.phone !== undefined) payload.phone = input.phone.trim() || null
  if (input.email !== undefined) payload.email = input.email.trim() || null
  if (input.notes !== undefined) payload.notes = input.notes.trim() || null
  if (input.isActive !== undefined) payload.is_active = input.isActive

  const { error } = await supabase.from('suppliers').update(payload).eq('id', id)
  if (error) throw error
}

export async function deleteSupplier(id: string): Promise<void> {
  const { error } = await supabase.from('suppliers').delete().eq('id', id)
  if (error) throw error
}
