import { useEffect, useState, type FormEvent } from 'react'
import { formatPrice, MIN_COP, parseOptionalCop } from '@/lib/format'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  fetchCompanySettings,
  fetchFinancialAccounts,
  fetchPaymentMethods,
  fetchTreasuryBalances,
  fetchWarehouses,
  updateCompanySettings,
  updateFinancialAccountOpening,
  type CompanySettings,
  type FinancialAccount,
  type PaymentMethod,
  type TreasuryBalance,
  type Warehouse,
} from '@/lib/companySettings'

type Tab = 'empresa' | 'bodegas' | 'tesoreria'

export function AdminSettingsPage() {
  const [tab, setTab] = useState<Tab>('empresa')
  const [settings, setSettings] = useState<CompanySettings | null>(null)
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [accounts, setAccounts] = useState<FinancialAccount[]>([])
  const [methods, setMethods] = useState<PaymentMethod[]>([])
  const [treasury, setTreasury] = useState<TreasuryBalance[]>([])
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
      const [company, wh, acc, pm, tre] = await Promise.all([
        fetchCompanySettings(),
        fetchWarehouses(),
        fetchFinancialAccounts(),
        fetchPaymentMethods(),
        fetchTreasuryBalances().catch(() => [] as TreasuryBalance[]),
      ])
      setSettings(company)
      setWarehouses(wh)
      setAccounts(acc)
      setMethods(pm)
      setTreasury(tre)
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

  async function handleOpening(accountId: string, raw: string) {
    setError(null)
    setSuccess(null)
    const amount = parseOptionalCop(raw)
    if (amount != null && amount < MIN_COP && amount !== 0) {
      setError(`El saldo inicial mínimo es ${formatPrice(MIN_COP)} (o cero).`)
      return
    }
    try {
      await updateFinancialAccountOpening(accountId, amount ?? 0)
      const tre = await fetchTreasuryBalances().catch(() => [] as TreasuryBalance[])
      setAccounts((prev) =>
        prev.map((a) =>
          a.id === accountId ? { ...a, opening_balance: amount ?? 0 } : a
        )
      )
      setTreasury(tre)
      setSuccess('Saldo inicial actualizado.')
    } catch (err) {
      setError(formatSupabaseError(err))
    }
  }

  if (loading) return <p>Cargando configuración…</p>

  return (
    <div>
      <h1>Configuración</h1>
      <p className="muted">
        Empresa, bodegas y medios de pago. Usuarios, colores y tallas no se
        cambian aquí.
      </p>

      <div className="admin-tabs">
        {(
          [
            ['empresa', 'Empresa'],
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
            Correo
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </label>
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
          <button type="submit" disabled={submitting}>
            {submitting ? 'Guardando…' : 'Guardar empresa'}
          </button>
        </form>
      )}

      {tab === 'bodegas' && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Código</th>
                <th>Nombre</th>
                <th>Tipo</th>
                <th>Tienda online</th>
              </tr>
            </thead>
            <tbody>
              {warehouses.map((w) => (
                <tr key={w.id}>
                  <td>{w.code}</td>
                  <td>{w.name}</td>
                  <td>{w.kind}</td>
                  <td>{w.maps_to_store ? 'Sí' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            Cada vendedor sigue siendo una ubicación de custodia (sin cambiar
            tallas ni colores). No se vende desde bodega en tránsito.
          </p>
        </div>
      )}

      {tab === 'tesoreria' && (
        <>
          <h2>Cuentas (caja, bancos, billeteras)</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Cuenta</th>
                  <th>Tipo</th>
                  <th>Saldo inicial</th>
                  <th>Saldo actual</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((a) => (
                  <tr key={a.id}>
                    <td>{a.name}</td>
                    <td>{a.kind}</td>
                    <td>
                      <input
                        defaultValue={a.opening_balance || ''}
                        inputMode="numeric"
                        aria-label={`Saldo inicial ${a.name}`}
                        onBlur={(e) => handleOpening(a.id, e.target.value)}
                      />
                    </td>
                    <td>
                      {formatPrice(
                        treasury.find((t) => t.id === a.id)?.balance ?? a.opening_balance
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2>Medios de pago</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Medio</th>
                  <th>Cuenta</th>
                  <th>Crédito</th>
                </tr>
              </thead>
              <tbody>
                {methods.map((m) => (
                  <tr key={m.id}>
                    <td>{m.name}</td>
                    <td>
                      {accounts.find((a) => a.id === m.financial_account_id)?.name ??
                        (m.is_credit ? 'Cartera' : '—')}
                    </td>
                    <td>{m.is_credit ? 'Sí' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">
            Efectivo, Nequi y bancos no se mezclan. El pago mixto se conectará
            en ventas.
          </p>
        </>
      )}
    </div>
  )
}
