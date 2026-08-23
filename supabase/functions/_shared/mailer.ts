import { type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { fetchCompanyNotifyEmails, sendResendEmail } from './resendMail.ts'

export type SmtpSecure = 'starttls' | 'ssl' | 'none'

export interface MailSettings {
  from_name: string
  from_email: string | null
  smtp_host: string | null
  smtp_port: number
  smtp_user: string | null
  smtp_password: string | null
  smtp_secure: SmtpSecure
  smtp_enabled: boolean
}

export async function loadMailSettings(adminClient: SupabaseClient): Promise<MailSettings | null> {
  const { data, error } = await adminClient
    .from('mail_settings')
    .select(
      'from_name, from_email, smtp_host, smtp_port, smtp_user, smtp_password, smtp_secure, smtp_enabled'
    )
    .eq('is_singleton', true)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  return data as MailSettings
}

export function formatFromHeader(settings: MailSettings | null): string {
  const envFrom = Deno.env.get('RESEND_FROM_EMAIL')?.trim() || 'onboarding@resend.dev'
  const email = String(settings?.from_email ?? '').trim() || envFrom
  const name = String(settings?.from_name ?? '').trim() || 'ELUNA'
  if (email.includes('<')) return email
  return `${name} <${email}>`
}

export function siteUrl(): string {
  return (
    Deno.env.get('PUBLIC_SITE_URL')?.trim() ||
    Deno.env.get('WOMPI_REDIRECT_BASE')?.trim() ||
    'https://eluna-7y4.pages.dev'
  )
}

function smtpReady(settings: MailSettings | null): settings is MailSettings {
  return Boolean(
    settings?.smtp_enabled &&
      settings.smtp_host &&
      settings.smtp_user &&
      settings.smtp_password &&
      settings.from_email
  )
}

function smtpConnection(settings: MailSettings) {
  const hostname = String(settings.smtp_host ?? '').trim()
  const fromEmail = String(settings.from_email ?? '').trim()
  const usernameRaw = String(settings.smtp_user ?? '').trim()
  const isGmail = /gmail\.com$/i.test(hostname)
  const username = isGmail && !usernameRaw.includes('@') ? fromEmail : usernameRaw
  const password = String(settings.smtp_password ?? '').replace(/\s+/g, '')
  const port = isGmail ? 465 : settings.smtp_port
  const tls = isGmail || settings.smtp_secure === 'ssl' || port === 465
  return {
    hostname,
    port,
    tls,
    auth: { username, password },
  }
}

async function sendViaSmtp(
  settings: MailSettings,
  input: {
    from: string
    to: string[]
    cc?: string[]
    subject: string
    html: string
    text: string
  }
): Promise<void> {
  const { SMTPClient } = await import('https://deno.land/x/denomailer@1.4.0/mod.ts')
  const connection = smtpConnection(settings)
  const client = new SMTPClient({ connection })

  try {
    await withTimeout(
      client.send({
        from: input.from,
        to: input.to,
        cc: input.cc?.length ? input.cc : undefined,
        subject: input.subject,
        content: input.text,
        html: input.html,
      }),
      20_000,
      'El servidor SMTP no respondió a tiempo'
    )
  } finally {
    try {
      await client.close()
    } catch {
      // ignore
    }
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: number | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer)
  })
}

export async function sendAppEmail(
  adminClient: SupabaseClient,
  input: {
    to: string[]
    cc?: string[]
    subject: string
    html: string
    text: string
    /** Si es true, no usa Resend cuando falla SMTP (correo de prueba). */
    requireSmtp?: boolean
  }
): Promise<{ via: 'smtp' | 'resend' }> {
  const settings = await loadMailSettings(adminClient)
  const from = formatFromHeader(settings)
  const to = uniqueEmails(input.to)
  const cc = uniqueEmails(input.cc ?? []).filter((email) => !to.includes(email))
  if (to.length === 0) throw new Error('No hay destinatario de correo')

  if (smtpReady(settings)) {
    try {
      await sendViaSmtp(settings, { from, to, cc, subject: input.subject, html: input.html, text: input.text })
      return { via: 'smtp' }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (input.requireSmtp) {
        throw new Error(
          `SMTP: ${msg}. Revisa host, puerto, usuario y contraseña. Gmail pide una contraseña de aplicación.`
        )
      }
      console.warn('SMTP falló, se intenta Resend:', msg)
    }
  } else if (input.requireSmtp) {
    throw new Error('Activa SMTP y guarda host, usuario, contraseña y correo remitente.')
  }

  const resendApiKey = Deno.env.get('RESEND_API_KEY')?.trim()
  if (!resendApiKey) {
    throw new Error('Configura SMTP en Configuración → Correo, o la clave RESEND_API_KEY.')
  }
  await sendResendEmail({
    apiKey: resendApiKey,
    from,
    to,
    cc,
    subject: input.subject,
    html: input.html,
    text: input.text,
  })
  return { via: 'resend' }
}

export async function sendTestEmail(adminClient: SupabaseClient, toEmail: string): Promise<{ via: 'smtp' | 'resend' }> {
  const to = uniqueEmails([toEmail])
  if (to.length === 0) throw new Error('Indica un correo válido para la prueba')
  const notify = await fetchCompanyNotifyEmails(adminClient)
  return sendAppEmail(adminClient, {
    to,
    cc: notify,
    subject: 'Prueba de correo — ELUNA',
    html: `<p>Este es un correo de prueba de <strong>ELUNA</strong>.</p>
<p>Si lo recibiste, la cuenta SMTP (o el envío de respaldo) está lista para facturas y avisos.</p>`,
    text: 'Este es un correo de prueba de ELUNA. Si lo recibiste, el envío está listo para facturas y avisos.',
    requireSmtp: true,
  })
}

function uniqueEmails(list: Array<string | null | undefined>): string[] {
  return [
    ...new Set(
      list
        .map((email) => String(email ?? '').trim().toLowerCase())
        .filter((email) => email.includes('@'))
    ),
  ]
}
