import { type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'

export function formatCop(value: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(value)
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export function getResendConfig() {
  const resendApiKey = Deno.env.get('RESEND_API_KEY')?.trim()
  const fromEmail = Deno.env.get('RESEND_FROM_EMAIL')?.trim() || 'onboarding@resend.dev'
  const siteUrl =
    Deno.env.get('PUBLIC_SITE_URL')?.trim() ||
    Deno.env.get('WOMPI_REDIRECT_BASE')?.trim() ||
    'https://eluna-7y4.pages.dev'
  return { resendApiKey, fromEmail, siteUrl }
}

export async function fetchCompanyNotifyEmails(
  adminClient: SupabaseClient
): Promise<string[]> {
  const extra = Deno.env.get('ACCOUNTING_NOTIFY_EMAIL')?.trim().toLowerCase()
  const emails = new Set<string>()
  if (extra) emails.add(extra)

  const { data: company } = await adminClient
    .from('company_settings')
    .select('email')
    .eq('is_singleton', true)
    .maybeSingle()
  const companyEmail = String(company?.email ?? '').trim().toLowerCase()
  if (companyEmail.includes('@')) emails.add(companyEmail)

  if (emails.size === 0) {
    const { data: admins } = await adminClient
      .from('profiles')
      .select('id')
      .eq('is_admin', true)
    const ids = (admins ?? []).map((row) => row.id)
    if (ids.length > 0) {
      const { data: users } = await adminClient.auth.admin.listUsers()
      for (const user of users?.users ?? []) {
        if (ids.includes(user.id) && user.email) emails.add(user.email.toLowerCase())
      }
    }
  }

  return [...emails]
}

export async function sendResendEmail(input: {
  apiKey: string
  from: string
  to: string[]
  cc?: string[]
  subject: string
  html: string
  text: string
}): Promise<void> {
  const to = uniqueEmails(input.to)
  if (to.length === 0) throw new Error('No hay destinatario de correo')
  const cc = uniqueEmails(input.cc ?? []).filter((email) => !to.includes(email))

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: input.from,
      to,
      ...(cc.length ? { cc } : {}),
      subject: input.subject,
      html: input.html,
      text: input.text,
    }),
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Resend ${res.status}: ${body}`)
  }
}

function uniqueEmails(list: Array<string | null | undefined>): string[] {
  return [...new Set(list.map((email) => String(email ?? '').trim().toLowerCase()).filter((email) => email.includes('@')))]
}
