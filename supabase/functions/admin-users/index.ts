/**
 * Gestión de usuarios (solo admins autenticados).
 * Secrets: SUPABASE_SERVICE_ROLE_KEY (automático en Edge Functions)
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { corsHeaders, jsonResponse, requireAdmin, type AdminContext } from '../_shared/adminAuth.ts'

type AdminUserRow = {
  id: string
  email: string
  full_name: string | null
  phone: string | null
  is_admin: boolean
  is_vendor: boolean
  created_at: string
}

async function listUsers(adminClient: AdminContext['adminClient']) {
  const { data: authData, error: authError } = await adminClient.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  })
  if (authError) throw authError

  const ids = authData.users.map((u) => u.id)
  const { data: profiles, error: profileError } = await adminClient
    .from('profiles')
    .select('id, full_name, phone, is_admin, is_vendor, created_at')
    .in('id', ids)

  if (profileError) throw profileError

  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]))

  const users: AdminUserRow[] = authData.users
    .map((u) => {
      const profile = profileMap.get(u.id)
      return {
        id: u.id,
        email: u.email ?? '',
        full_name: profile?.full_name ?? (u.user_metadata?.full_name as string | undefined) ?? null,
        phone: profile?.phone ?? null,
        is_admin: profile?.is_admin ?? false,
        is_vendor: profile?.is_vendor ?? false,
        created_at: profile?.created_at ?? u.created_at,
      }
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at))

  return users
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Método no permitido' }, 405)
  }

  try {
    const { callerId, adminClient } = await requireAdmin(req)
    const body = (await req.json()) as Record<string, unknown>
    const action = String(body.action ?? '')

    if (action === 'list') {
      const users = await listUsers(adminClient)
      return jsonResponse({ users })
    }

    if (action === 'create') {
      const email = String(body.email ?? '').trim().toLowerCase()
      const password = String(body.password ?? '')
      const fullName = String(body.full_name ?? '').trim() || null
      const isAdmin = Boolean(body.is_admin)
      const isVendor = Boolean(body.is_vendor)

      if (!email || !password) {
        return jsonResponse({ error: 'Correo y contraseña son obligatorios.' }, 400)
      }
      if (password.length < 8) {
        return jsonResponse({ error: 'La contraseña debe tener al menos 8 caracteres.' }, 400)
      }

      const { data, error } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: fullName ? { full_name: fullName } : undefined,
      })
      if (error) throw error

      const userId = data.user?.id
      if (!userId) throw new Error('No se pudo crear el usuario')

      const profileUpdate: Record<string, unknown> = {}
      if (fullName) profileUpdate.full_name = fullName
      if (isAdmin) profileUpdate.is_admin = true
      if (isVendor) profileUpdate.is_vendor = true

      if (Object.keys(profileUpdate).length > 0) {
        const { error: profileError } = await adminClient
          .from('profiles')
          .update(profileUpdate)
          .eq('id', userId)
        if (profileError) throw profileError
      }

      const users = await listUsers(adminClient)
      const created = users.find((u) => u.id === userId)
      return jsonResponse({ user: created, users })
    }

    if (action === 'update') {
      const userId = String(body.userId ?? '')
      if (!userId) return jsonResponse({ error: 'Usuario no indicado.' }, 400)

      const fullName =
        body.full_name !== undefined ? String(body.full_name ?? '').trim() || null : undefined
      const phone =
        body.phone !== undefined ? String(body.phone ?? '').trim() || null : undefined
      const isAdmin = body.is_admin !== undefined ? Boolean(body.is_admin) : undefined
      const isVendor = body.is_vendor !== undefined ? Boolean(body.is_vendor) : undefined
      const password = body.password !== undefined ? String(body.password ?? '') : undefined

      if (password !== undefined && password.length > 0 && password.length < 8) {
        return jsonResponse({ error: 'La contraseña debe tener al menos 8 caracteres.' }, 400)
      }

      if (userId === callerId && isAdmin === false) {
        return jsonResponse({ error: 'No puedes quitarte el rol de administrador a ti mismo.' }, 400)
      }

      if (password) {
        const { error } = await adminClient.auth.admin.updateUserById(userId, { password })
        if (error) throw error
      }

      const profileUpdate: Record<string, unknown> = {}
      if (fullName !== undefined) profileUpdate.full_name = fullName
      if (phone !== undefined) profileUpdate.phone = phone
      if (isAdmin !== undefined) profileUpdate.is_admin = isAdmin
      if (isVendor !== undefined) profileUpdate.is_vendor = isVendor

      if (Object.keys(profileUpdate).length > 0) {
        const { error } = await adminClient.from('profiles').update(profileUpdate).eq('id', userId)
        if (error) throw error
      }

      const users = await listUsers(adminClient)
      const updated = users.find((u) => u.id === userId)
      return jsonResponse({ user: updated, users })
    }

    if (action === 'delete') {
      const userId = String(body.userId ?? '')
      if (!userId) return jsonResponse({ error: 'Usuario no indicado.' }, 400)

      if (userId === callerId) {
        return jsonResponse({ error: 'No puedes eliminar tu propia cuenta.' }, 400)
      }

      const { error } = await adminClient.auth.admin.deleteUser(userId)
      if (error) throw error

      const users = await listUsers(adminClient)
      return jsonResponse({ users })
    }

    return jsonResponse({ error: 'Acción no válida.' }, 400)
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    const status = message === 'No autorizado' ? 403 : 400
    console.error('admin-users:', message)
    return jsonResponse({ error: message }, status)
  }
})
