export function cleanSecret(value: string | undefined): string | undefined {
  if (!value) return value
  return value.trim().replace(/^['"]|['"]$/g, '')
}

export function wompiApiBase(publicKey: string): string {
  return publicKey.startsWith('pub_test_')
    ? 'https://sandbox.wompi.co/v1'
    : 'https://production.wompi.co/v1'
}

export function orderIdFromReference(reference: string): string | null {
  const m = /^eluna-([0-9a-f-]{36})/i.exec(reference)
  return m?.[1] ?? null
}

export function getServiceRoleKey(): string | null {
  // Supabase inyecta SUPABASE_SERVICE_ROLE_KEY automáticamente (no se puede crear en Secrets).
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
    // ignore
  }
  return null
}

export type WompiTransaction = {
  id?: string
  status?: string
  reference?: string
  amount_in_cents?: number
}

export async function fetchWompiTransaction(
  apiBase: string,
  publicKey: string,
  transactionId: string
): Promise<WompiTransaction | null> {
  const res = await fetch(
    `${apiBase}/transactions/${encodeURIComponent(transactionId)}`,
    { headers: { Authorization: `Bearer ${publicKey}` } }
  )
  if (!res.ok) {
    console.error('wompi API', res.status, await res.text())
    return null
  }
  const body = (await res.json()) as { data?: WompiTransaction }
  return body.data ?? null
}
