import { useEffect, useState, type FormEvent } from 'react'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  fetchMailSettings,
  saveMailSettings,
  sendTestMail,
  type SmtpSecure,
} from '@/lib/mailSettings'
import { IconButton } from '@/components/IconButton'

function normalizeSmtpPassword(value: string): string {
  return value.replace(/[\s\u00a0\u200b]+/g, '')
}

const PRESETS: Record<string, { host: string; port: number; secure: SmtpSecure }> = {
  gmail: { host: 'smtp.gmail.com', port: 465, secure: 'ssl' },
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
  const [editingPassword, setEditingPassword] = useState(false)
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
      setEditingPassword(!mail.password_set)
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
      const nextPassword = editingPassword ? normalizeSmtpPassword(form.smtp_password) : ''
      if (editingPassword && form.smtp_enabled && !nextPassword) {
        setError('Pega la contraseña de aplicación o cancela la edición para dejar la que ya está guardada.')
        setSaving(false)
        return
      }
      if (editingPassword && form.smtp_enabled && nextPassword) {
        const gmail = /gmail\.com$/i.test(form.smtp_host)
        if (gmail && nextPassword.length !== 16) {
          setError(
            `Gmail espera 16 letras. Pegaste ${nextPassword.length} (los espacios no cuentan). Copia de nuevo la clave completa.`
          )
          setSaving(false)
          return
        }
      }
      const saved = await saveMailSettings({
        fromName: form.from_name,
        fromEmail: form.from_email,
        smtpHost: form.smtp_host,
        smtpPort: Number.isFinite(port) ? port : 587,
        smtpUser: form.smtp_user,
        smtpPassword: nextPassword,
        smtpSecure: form.smtp_secure,
        smtpEnabled: form.smtp_enabled,
      })
      setPasswordSet(saved.password_set)
      setEditingPassword(false)
      setForm((prev) => ({ ...prev, smtp_password: '' }))
      setSuccess(
        nextPassword
          ? 'Contraseña de aplicación guardada. El resto de datos SMTP no se tocó de más.'
          : 'Datos SMTP guardados. La contraseña anterior se conservó.'
      )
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
          Empresa (pestaña Empresa) recibe copia. Con Gmail: marca «Usar SMTP», usuario = el correo
          completo (holaeluna@gmail.com), puerto 465 SSL y una contraseña de aplicación (16 letras).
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
        <div className="smtp-password-block">
          <span className="smtp-password-label">Contraseña SMTP (clave de aplicación de Gmail)</span>
          {passwordSet && !editingPassword ? (
            <div className="smtp-password-row">
              <p className="smtp-password-status">Guardada. No se cambia al guardar el resto del formulario.</p>
              <IconButton
                type="button"
                icon="edit"
                variant="ghost"
                label="Editar contraseña"
                onClick={() => {
                  setEditingPassword(true)
                  setForm((prev) => ({ ...prev, smtp_password: '' }))
                  setError(null)
                  setSuccess(null)
                }}
              />
            </div>
          ) : (
            <>
              <div className="smtp-password-row">
                <input
                  type="text"
                  name="eluna-smtp-app-password"
                  value={form.smtp_password}
                  onChange={(e) => setForm({ ...form, smtp_password: e.target.value })}
                  placeholder="xxxx xxxx xxxx xxxx  (tal como la muestra Gmail)"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  required={form.smtp_enabled}
                />
                {passwordSet && (
                  <IconButton
                    type="button"
                    icon="cancel"
                    variant="ghost"
                    label="Cancelar edición"
                    onClick={() => {
                      setEditingPassword(false)
                      setForm((prev) => ({ ...prev, smtp_password: '' }))
                    }}
                  />
                )}
              </div>
              <p className="muted small">
                Pégala con espacios, igual que Gmail. Al guardar se quedan solo las letras
                ({normalizeSmtpPassword(form.smtp_password).length} de 16).
              </p>
            </>
          )}
        </div>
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
