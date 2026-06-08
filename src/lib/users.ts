import { supabase, isSupabaseConfigured } from '@/lib/supabase'

export interface AdminUser {
  id: string
  email: string
  full_name: string | null
  phone: string | null
  is_admin: boolean
  is_vendor: boolean
  created_at: string
}

type AdminUsersResponse = {
  users?: AdminUser[]
  user?: AdminUser
  error?: string
}

async function invokeAdminUsers(body: Record<string, unknown>): Promise<AdminUsersResponse> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase no configurado')
  }

  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (error) throw error

  const payload = (data ?? {}) as AdminUsersResponse
  if (payload.error) throw new Error(payload.error)
  return payload
}

export async function fetchAdminUsers(): Promise<AdminUser[]> {
  const { users } = await invokeAdminUsers({ action: 'list' })
  return users ?? []
}

export interface CreateAdminUserInput {
  email: string
  password: string
  full_name?: string
  is_admin?: boolean
  is_vendor?: boolean
}

export async function createAdminUser(input: CreateAdminUserInput): Promise<AdminUser[]> {
  const { users } = await invokeAdminUsers({
    action: 'create',
    email: input.email,
    password: input.password,
    full_name: input.full_name ?? '',
    is_admin: input.is_admin ?? false,
    is_vendor: input.is_vendor ?? false,
  })
  return users ?? []
}

export interface UpdateAdminUserInput {
  userId: string
  full_name?: string
  phone?: string
  is_admin?: boolean
  is_vendor?: boolean
  password?: string
}

export async function updateAdminUser(input: UpdateAdminUserInput): Promise<AdminUser[]> {
  const { users } = await invokeAdminUsers({
    action: 'update',
    userId: input.userId,
    full_name: input.full_name,
    phone: input.phone,
    is_admin: input.is_admin,
    is_vendor: input.is_vendor,
    password: input.password,
  })
  return users ?? []
}

export async function deleteAdminUser(userId: string): Promise<AdminUser[]> {
  const { users } = await invokeAdminUsers({ action: 'delete', userId })
  return users ?? []
}
