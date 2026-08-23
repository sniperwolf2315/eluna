import { useEffect, useState, type FormEvent } from 'react'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  fetchMailSettings,
  saveMailSettings,
  sendTestMail,
  type SmtpSecure,
} from '@/lib/mailSettings'
import { IconButton } from '@/components/IconButton'

const PRESETS: Record<string, { host: string; port: number; secure: SmtpSecure }> = {
  gmail: { host: 'smtp.gmail.com', port: 587, secure: 'starttls' },
  outlook: { host: 'smtp.office365.com', port: 587, secure: 'starttls' },
  zoho: { host: 'smtp.zoho.com', port: 587, secure: 'starttls' },
}

export function MailSettingsPanel() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [passwordSet, setPasswordSet] = useState(false)
  const [testTo, setTestTo] = useState('')
  const [form, setForm] = useState({
    from_name: 'ELUNA',
    from_email: '',
    smtp_host: '',
    smtp_port: '587',
    smtp_user: '',
    smtp_password: '',
    smtp_secure: 'starttls' as SmtpSecure,
    smtp_enabled: false,
  })

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const mail = await fetchMailSettings()
      setPasswordSet(mail.password_set)
      setForm({
        from_name: mail.from_name || 'ELUNA',
        from_email: mail.from_email ?? '',
        smtp_host: mail.smtp_host ?? '',
        smtp_port: String(mail.smtp_port || 587),
        smtp_user: mail.smtp_user ?? '',
        smtp_password: '',
        smtp_secure: mail.smtp_secure,
        smtp_enabled: mail.smtp_enabled,
      })
      if (!testTo && mail.from_email) setTestTo(mail.from_email)
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  function applyPreset(value: string) {
    const preset = PRESETS[value]
    if (!preset) return
    setForm((prev) => ({
      ...prev,
      smtp_host: preset.host,
      smtp_port: String(preset.port),
      smtp_secure: preset.secure,
    }))
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      const port = Number.parseInt(form.smtp_port, 10)
      const saved = await saveMailSettings({
        fromName: form.from_name,
        fromEmail: form.from_email,
        smtpHost: form.smtp_host,
        smtpPort: Number.isFinite(port) ? port : 587,
        smtpUser: form.smtp_user,
        smtpPassword: form.smtp_password,
        smtpSecure: form.smtp_secure,
        smtpEnabled: form.smtp_enabled,
      })
      setPasswordSet(saved.password_set)
      setForm((prev) => ({ ...prev, smtp_password: '' }))
      setSuccess('Datos SMTP guardados. Las facturas y avisos usarán esta cuenta.')
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleTest() {
    setTesting(true)
    setError(null)
    setSuccess(null)
    try {
      await sendTestMail(testTo || form.from_email)
      setSuccess(`Correo de prueba enviado a ${testTo || form.from_email}. Revisa bandeja de entrada y spam.`)
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setTesting(false)
    }
  }

  if (loading) return <p>Cargando correo…</p>

  return (
    <div>
      {error && <p className="error-text admin-alert">{error}</p>}
      {success && <p className="success-text admin-alert">{success}</p>}
      <form className="admin-form admin-form-wide" onSubmit={handleSave}>
        <p className="muted">
          Esta es la cuenta que <strong>envía</strong> facturas, extractos y avisos. El correo de
          Empresa (pestaña Empresa) recibe copia. Con Gmail usa una contraseña de aplicación, no la
          de ingreso.
        </p>
        <label className="admin-check">
          <input
            type="checkbox"
            checked={form.smtp_enabled}
            onChange={(e) => setForm({ ...form, smtp_enabled: e.target.checked })}
          />
          Usar SMTP para facturas y avisos
        </label>
        <label>
          Nombre que ve el cliente
          <input
            value={form.from_name}
            onChange={(e) => setForm({ ...form, from_name: e.target.value })}
            required
          />
        </label>
        <label>
          Correo remitente
          <input
            type="email"
            value={form.from_email}
            onChange={(e) => setForm({ ...form, from_email: e.target.value })}
            placeholder="ventas@tudominio.com"
            required={form.smtp_enabled}
          />
        </label>
        <label>
          Proveedor (rellena host y puerto)
          <select defaultValue="" onChange={(e) => applyPreset(e.target.value)}>
            <option value="">Elegir o dejar manual</option>
            <option value="gmail">Gmail / Google Workspace</option>
            <option value="outlook">Outlook / Microsoft 365</option>
            <option value="zoho">Zoho Mail</option>
          </select>
        </label>
        <label>
          Servidor SMTP
          <input
            value={form.smtp_host}
            onChange={(e) => setForm({ ...form, smtp_host: e.target.value })}
            placeholder="smtp.gmail.com"
            required={form.smtp_enabled}
          />
        </label>
        <div className="admin-form-row">
          <label>
            Puerto
            <input
              inputMode="numeric"
              value={form.smtp_port}
              onChange={(e) => setForm({ ...form, smtp_port: e.target.value })}
            />
          </label>
          <label>
            Seguridad
            <select
              value={form.smtp_secure}
              onChange={(e) => setForm({ ...form, smtp_secure: e.target.value as SmtpSecure })}
            >
              <option value="starttls">STARTTLS (587)</option>
              <option value="ssl">SSL/TLS (465)</option>
              <option value="none">Sin cifrado (no recomendado)</option>
            </select>
          </label>
        </div>
        <label>
          Usuario SMTP
          <input
            value={form.smtp_user}
            onChange={(e) => setForm({ ...form, smtp_user: e.target.value })}
            placeholder="Igual al correo, en la mayoría de proveedores"
            autoComplete="username"
            required={form.smtp_enabled}
          />
        </label>
        <label>
          Contraseña SMTP {passwordSet ? '(ya hay una guardada; déjalo vacío para no cambiarla)' : ''}
          <input
            type="password"
            value={form.smtp_password}
            onChange={(e) => setForm({ ...form, smtp_password: e.target.value })}
            placeholder={passwordSet ? '••••••••' : 'Contraseña o clave de aplicación'}
            autoComplete="new-password"
            required={form.smtp_enabled && !passwordSet}
          />
        </label>
        <IconButton
          type="submit"
          icon="save"
          variant="primary"
          label={saving ? 'Guardando…' : 'Guardar SMTP'}
          busy={saving}
          disabled={saving}
        />
      </form>

      <div className="admin-form admin-form-wide">
        <h2>Probar envío</h2>
        <p className="muted">Guarda primero. Te mandamos un correo de prueba con la cuenta SMTP.</p>
        <label>
          Enviar prueba a
          <input
            type="email"
            value={testTo}
            onChange={(e) => setTestTo(e.target.value)}
            placeholder="tu@correo.com"
          />
        </label>
        <button type="button" className="btn" onClick={handleTest} disabled={testing}>
          {testing ? 'Enviando…' : 'Enviar correo de prueba'}
        </button>
      </div>
    </div>
  )
}
