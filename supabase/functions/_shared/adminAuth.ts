import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { getServiceRoleKey } from './wompi.ts'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

export type AdminContext = {
  callerId: string
  adminClient: SupabaseClient
}

export async function requireAdmin(req: Request): Promise<AdminContext> {
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) throw new Error('No autorizado')

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = getServiceRoleKey()

  if (!supabaseUrl || !anonKey || !serviceKey) {
    throw new Error('Configuración del servidor incompleta')
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  })

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser()

  if (userError || !user) throw new Error('No autorizado')

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('is_admin')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError || !profile?.is_admin) throw new Error('No autorizado')

  return { callerId: user.id, adminClient }
}

export async function requireStaff(req: Request): Promise<AdminContext> {
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) throw new Error('No autorizado')

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = getServiceRoleKey()

  if (!supabaseUrl || !anonKey || !serviceKey) {
    throw new Error('Configuración del servidor incompleta')
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  })

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser()

  if (userError || !user) throw new Error('No autorizado')

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('is_admin, is_vendor')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError || (!profile?.is_admin && !profile?.is_vendor)) {
    throw new Error('No autorizado')
  }

  return { callerId: user.id, adminClient }
}

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
