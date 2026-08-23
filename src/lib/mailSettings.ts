import { supabase } from '@/lib/supabase'
import { formatEdgeFunctionError } from '@/lib/supabaseError'

function mailSettingsError(message: string): string {
  if (message.includes('smtp_incomplete')) {
    return 'Para activar SMTP indica servidor, usuario y correo remitente.'
  }
  if (message.includes('smtp_password_required')) {
    return 'Falta la contraseña SMTP (o clave de aplicación).'
  }
  if (message.includes('invalid_from_email')) {
    return 'El correo remitente no es válido.'
  }
  if (message.includes('invalid_smtp_port')) {
    return 'El puerto SMTP no es válido.'
  }
  if (message.includes('forbidden')) {
    return 'Solo el administrador puede cambiar el correo SMTP.'
  }
  return message
}

export type SmtpSecure = 'starttls' | 'ssl' | 'none'

export interface MailSettings {
  from_name: string
  from_email: string | null
  smtp_host: string | null
  smtp_port: number
  smtp_user: string | null
  smtp_secure: SmtpSecure
  smtp_enabled: boolean
  password_set: boolean
}

export async function fetchMailSettings(): Promise<MailSettings> {
  const { data, error } = await supabase.rpc('get_mail_settings')
  if (error) throw new Error(mailSettingsError(error.message))
  const raw = typeof data === 'string' ? JSON.parse(data) : data
  return {
    from_name: String(raw?.from_name ?? 'ELUNA'),
    from_email: raw?.from_email ?? null,
    smtp_host: raw?.smtp_host ?? null,
    smtp_port: Number(raw?.smtp_port ?? 587),
    smtp_user: raw?.smtp_user ?? null,
    smtp_secure: (raw?.smtp_secure as SmtpSecure) || 'starttls',
    smtp_enabled: Boolean(raw?.smtp_enabled),
    password_set: Boolean(raw?.password_set),
  }
}

export async function saveMailSettings(input: {
  fromName: string
  fromEmail: string
  smtpHost: string
  smtpPort: number
  smtpUser: string
  smtpPassword: string
  smtpSecure: SmtpSecure
  smtpEnabled: boolean
}): Promise<MailSettings> {
  const { data, error } = await supabase.rpc('save_mail_settings', {
    p_from_name: input.fromName,
    p_from_email: input.fromEmail,
    p_smtp_host: input.smtpHost,
    p_smtp_port: input.smtpPort,
    p_smtp_user: input.smtpUser,
    p_smtp_password: input.smtpPassword,
    p_smtp_secure: input.smtpSecure,
    p_smtp_enabled: input.smtpEnabled,
  })
  if (error) throw new Error(mailSettingsError(error.message))
  const raw = typeof data === 'string' ? JSON.parse(data) : data
  return {
    from_name: String(raw?.from_name ?? input.fromName),
    from_email: raw?.from_email ?? null,
    smtp_host: raw?.smtp_host ?? null,
    smtp_port: Number(raw?.smtp_port ?? input.smtpPort),
    smtp_user: raw?.smtp_user ?? null,
    smtp_secure: (raw?.smtp_secure as SmtpSecure) || input.smtpSecure,
    smtp_enabled: Boolean(raw?.smtp_enabled),
    password_set: Boolean(raw?.password_set),
  }
}

export async function sendTestMail(to: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('send-account-email', {
    body: { type: 'test', to },
  })
  if (error) throw new Error(await formatEdgeFunctionError(error))
  if (data?.error) throw new Error(String(data.error))
  return data?.via === 'smtp' ? 'smtp' : 'resend'
}
