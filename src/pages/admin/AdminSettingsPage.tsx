import { useEffect, useState, type FormEvent } from 'react'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  fetchCompanySettings,
  updateCompanySettings,
  type CompanySettings,
} from '@/lib/companySettings'
import { MailSettingsPanel } from '@/components/MailSettingsPanel'
import { TreasurySettingsPanel } from '@/components/TreasurySettingsPanel'
import { WarehouseSettingsPanel } from '@/components/WarehouseSettingsPanel'
import { IconButton } from '@/components/IconButton'

type Tab = 'empresa' | 'correo' | 'bodegas' | 'tesoreria'

export function AdminSettingsPage() {
  const [tab, setTab] = useState<Tab>('empresa')
  const [settings, setSettings] = useState<CompanySettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [form, setForm] = useState({
    nit: '',
    legal_name: '',
    trade_name: 'ELUNA',
    address: '',
    city: '',
    phone: '',
    email: '',
    tax_regime: '',
    tax_responsibilities: '',
    fiscal_year: '',
    inventory_valuation: 'promedio_ponderado',
  })

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const company = await fetchCompanySettings()
      setSettings(company)
      setForm({
        nit: company.nit ?? '',
        legal_name: company.legal_name ?? '',
        trade_name: company.trade_name,
        address: company.address ?? '',
        city: company.city ?? '',
        phone: company.phone ?? '',
        email: company.email ?? '',
        tax_regime: company.tax_regime ?? '',
        tax_responsibilities: company.tax_responsibilities ?? '',
        fiscal_year: company.fiscal_year ? String(company.fiscal_year) : '',
        inventory_valuation: company.inventory_valuation,
      })
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  async function handleCompany(e: FormEvent) {
    e.preventDefault()
    if (!settings) return
    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      const year = form.fiscal_year.trim()
        ? Number.parseInt(form.fiscal_year, 10)
        : null
      const updated = await updateCompanySettings(settings.id, {
        nit: form.nit.trim() || null,
        legal_name: form.legal_name.trim() || null,
        trade_name: form.trade_name.trim() || 'ELUNA',
        address: form.address.trim() || null,
        city: form.city.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        tax_regime: form.tax_regime.trim() || null,
        tax_responsibilities: form.tax_responsibilities.trim() || null,
        fiscal_year: year && Number.isFinite(year) ? year : null,
        inventory_valuation: form.inventory_valuation,
      })
      setSettings(updated)
      setSuccess('Datos de la empresa guardados.')
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <p>Cargando configuración…</p>

  return (
    <div>
      <h1>Configuración</h1>
      <p className="muted">
        Empresa, correo SMTP, bodegas y medios de pago. Usuarios, colores y tallas no se
        cambian aquí.
      </p>

      <div className="admin-tabs">
        {(
          [
            ['empresa', 'Empresa'],
            ['correo', 'Correo / SMTP'],
            ['bodegas', 'Bodegas'],
            ['tesoreria', 'Tesorería'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`btn btn-ghost ${tab === id ? 'admin-tab-active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="error-text admin-alert">{error}</p>}
      {success && <p className="success-text admin-alert">{success}</p>}

      {tab === 'empresa' && (
        <form className="admin-form admin-form-wide" onSubmit={handleCompany}>
          <label>
            Nombre comercial
            <input
              value={form.trade_name}
              onChange={(e) => setForm({ ...form, trade_name: e.target.value })}
              required
            />
          </label>
          <label>
            Razón social
            <input
              value={form.legal_name}
              onChange={(e) => setForm({ ...form, legal_name: e.target.value })}
            />
          </label>
          <label>
            NIT / documento
            <input
              value={form.nit}
              onChange={(e) => setForm({ ...form, nit: e.target.value })}
            />
          </label>
          <label>
            Dirección
            <input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </label>
          <label>
            Ciudad
            <input
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </label>
          <label>
            Teléfono
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </label>
          <label>
            Correo (copias de facturas, extractos y movimientos de inventario)
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </label>
          <p className="muted small">
            Este correo recibe copias. La cuenta que envía se define en Correo / SMTP.
          </p>
          <label>
            Régimen tributario
            <input
              value={form.tax_regime}
              onChange={(e) => setForm({ ...form, tax_regime: e.target.value })}
              placeholder="Validar con contador"
            />
          </label>
          <label>
            Responsabilidades
            <input
              value={form.tax_responsibilities}
              onChange={(e) =>
                setForm({ ...form, tax_responsibilities: e.target.value })
              }
            />
          </label>
          <label>
            Año fiscal
            <input
              inputMode="numeric"
              value={form.fiscal_year}
              onChange={(e) => setForm({ ...form, fiscal_year: e.target.value })}
            />
          </label>
          <label>
            Valoración de inventario
            <select
              value={form.inventory_valuation}
              onChange={(e) =>
                setForm({ ...form, inventory_valuation: e.target.value })
              }
            >
              <option value="promedio_ponderado">Costo promedio ponderado</option>
              <option value="fifo">FIFO</option>
            </select>
          </label>
          <p className="muted">Moneda: COP. Redondeo actual de la tienda: mínimo $50.</p>
          <div className="form-actions">
            <IconButton
              type="submit"
              icon="save"
              variant="primary"
              label={submitting ? 'Guardando…' : 'Guardar empresa'}
              busy={submitting}
              disabled={submitting}
            />
          </div>
        </form>
      )}

      {tab === 'correo' && <MailSettingsPanel />}
      {tab === 'bodegas' && <WarehouseSettingsPanel />}
      {tab === 'tesoreria' && <TreasurySettingsPanel />}
    </div>
  )
}
