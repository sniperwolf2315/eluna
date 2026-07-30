import { useEffect, useState, type FormEvent } from 'react'
import { AdminPeriodClosuresPanel } from '@/components/AdminPeriodClosuresPanel'
import { formatPrice, MIN_COP, parseOptionalCop } from '@/lib/format'
import { formatSupabaseError } from '@/lib/supabaseError'
import { fetchSuppliers } from '@/lib/suppliers'
import {
  createBusinessExpense,
  expenseTypeLabel,
  fetchAccountingReport,
  netProfit,
  totalIncome,
  type AccountingGroupBy,
  type AccountingReport,
  type ExpenseType,
} from '@/lib/accounting'
import {
  fetchVendorLedgerForAccounting,
  ledgerTypeLabel,
  type VendorAccountingLedgerEntry,
} from '@/lib/vendorWallet'
import type { Supplier } from '@/types/database'

type AccountingTab = 'live' | 'weekly' | 'monthly'

function defaultFrom() {
  const d = new Date()
  d.setDate(d.getDate() - 30)
  return d.toISOString().slice(0, 10)
}

export function AdminAccountingPage() {
  const [tab, setTab] = useState<AccountingTab>('live')
  const [report, setReport] = useState<AccountingReport | null>(null)
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [from, setFrom] = useState(defaultFrom())
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10))
  const [groupBy, setGroupBy] = useState<AccountingGroupBy>('day')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [expenseType, setExpenseType] = useState<ExpenseType>('proveedor')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expenseDesc, setExpenseDesc] = useState('')
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10))
  const [expenseSupplierId, setExpenseSupplierId] = useState('')
  const [vendorLedger, setVendorLedger] = useState<VendorAccountingLedgerEntry[]>([])
  const [vendorLedgerFilter, setVendorLedgerFilter] = useState('')

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const [data, sups, ledger] = await Promise.all([
        fetchAccountingReport({ from, to, groupBy }),
        fetchSuppliers(),
        fetchVendorLedgerForAccounting({ from, to }),
      ])
      setReport(data)
      setSuppliers(sups.filter((s) => s.is_active))
      setVendorLedger(ledger)
    } catch (err) {
      setError(formatSupabaseError(err))
      setReport(null)
      setVendorLedger([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  async function handleFilter(e: FormEvent) {
    e.preventDefault()
    await load()
  }

  async function handleExpense(e: FormEvent) {
    e.preventDefault()
    const amount = parseOptionalCop(expenseAmount)
    if (amount == null || !expenseDesc.trim()) {
      setError(`Indica descripción y monto mínimo ${formatPrice(MIN_COP)}.`)
      return
    }
    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      await createBusinessExpense({
        expenseType,
        amount,
        description: expenseDesc.trim(),
        expenseDate,
        supplierId: expenseSupplierId || null,
      })
      setSuccess('Gasto registrado.')
      setExpenseAmount('')
      setExpenseDesc('')
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  const summary = report?.summary
  const filteredVendorLedger = vendorLedgerFilter
    ? vendorLedger.filter((row) => row.vendor_id === vendorLedgerFilter)
    : vendorLedger
  const vendorOptions = Array.from(
    new Map(
      vendorLedger.map((row) => [
        row.vendor_id,
        { id: row.vendor_id, name: row.vendor_name || row.vendor_email },
      ])
    ).values()
  )

  return (
    <div>
      <div className="section-header">
        <h1>Contabilidad</h1>
      </div>
      <p className="muted">
        Vista en vivo, cierres semanales (cada domingo) y cierres mensuales con arrastre de cartera.
      </p>

      <div className="admin-tabs">
        {(
          [
            ['live', 'En vivo'],
            ['weekly', 'Cierres semanales'],
            ['monthly', 'Cierres mensuales'],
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

      {tab === 'weekly' && (
        <AdminPeriodClosuresPanel
          type="weekly"
          onMessage={(m) => {
            if (m.error) setError(m.error)
            if (m.success) setSuccess(m.success)
          }}
        />
      )}

      {tab === 'monthly' && (
        <AdminPeriodClosuresPanel
          type="monthly"
          onMessage={(m) => {
            if (m.error) setError(m.error)
            if (m.success) setSuccess(m.success)
          }}
        />
      )}

      {tab !== 'live' && (
        <>
          {error && <p className="error-text admin-alert">{error}</p>}
          {success && <p className="success-text admin-alert">{success}</p>}
        </>
      )}

      {tab === 'live' && (
      <>
      <form className="form admin-form admin-card admin-filter-form" onSubmit={handleFilter}>
        <div className="form-row">
          <label>
            Desde
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            Hasta
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label>
            Agrupar
            <select
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as AccountingGroupBy)}
            >
              <option value="day">Por día</option>
              <option value="week">Por semana</option>
              <option value="month">Por mes</option>
            </select>
          </label>
          <button type="submit" className="btn btn-primary">
            Aplicar filtro
          </button>
        </div>
      </form>

      {error && <p className="error-text admin-alert">{error}</p>}
      {success && <p className="success-text admin-alert">{success}</p>}
      {loading && <p className="muted">Cargando…</p>}

      {summary && (
        <>
          <div className="admin-wallet-summary accounting-summary">
            <div>
              <p className="muted small">Ingresos totales</p>
              <p className="admin-wallet-balance">{formatPrice(totalIncome(summary))}</p>
            </div>
            <div>
              <p className="muted small">Gastos</p>
              <p className="admin-wallet-balance">{formatPrice(summary.expenses_total)}</p>
            </div>
            <div>
              <p className="muted small">Resultado período</p>
              <p className={`admin-wallet-balance ${netProfit(summary) >= 0 ? 'text-ok' : ''}`}>
                {formatPrice(netProfit(summary))}
              </p>
            </div>
            <div>
              <p className="muted small">Deuda clientes</p>
              <strong>{formatPrice(summary.customer_debt)}</strong>
            </div>
            <div>
              <p className="muted small">Deuda vendedores</p>
              <strong>{formatPrice(summary.vendor_debt)}</strong>
            </div>
          </div>

          <div className="admin-vendor-panels">
            <div className="admin-card">
              <h2>Ingresos del período</h2>
              <ul className="accounting-breakdown">
                <li>
                  <span>Tienda online (pagado)</span>
                  <strong>{formatPrice(summary.online_sales)}</strong>
                </li>
                <li>
                  <span>Ventas físicas contado</span>
                  <strong>{formatPrice(summary.retail_cash)}</strong>
                </li>
                <li>
                  <span>Abonos clientes</span>
                  <strong>{formatPrice(summary.customer_payments)}</strong>
                </li>
                <li>
                  <span>Abonos vendedores</span>
                  <strong>{formatPrice(summary.vendor_payments)}</strong>
                </li>
              </ul>
            </div>

            <div className="admin-card">
              <h2>Inversión y gastos</h2>
              <ul className="accounting-breakdown">
                <li>
                  <span>Inversión en mercancía</span>
                  <strong>{formatPrice(summary.merchandise_investment ?? 0)}</strong>
                </li>
                <li>
                  <span>Total gastos período</span>
                  <strong>{formatPrice(summary.expenses_total)}</strong>
                </li>
              </ul>
              <p className="muted small">
                La inversión en mercancía se incluye en los gastos totales y reduce el resultado del
                período.
              </p>
            </div>

            <div className="admin-card">
              <h2>Gastos por tipo</h2>
              {report.expenses_by_type.length === 0 ? (
                <p className="muted">Sin gastos en el período.</p>
              ) : (
                <ul className="accounting-breakdown">
                  {report.expenses_by_type.map((row) => (
                    <li key={row.expense_type}>
                      <span>{expenseTypeLabel(row.expense_type)}</span>
                      <strong>{formatPrice(row.total)}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <form className="form admin-form admin-card" onSubmit={handleExpense}>
            <h2>Registrar gasto</h2>
            <div className="form-row">
              <label>
                Tipo
                <select
                  value={expenseType}
                  onChange={(e) => setExpenseType(e.target.value as ExpenseType)}
                >
                  <option value="inversion_mercancia">Inversión en mercancía</option>
                  <option value="proveedor">Pago proveedor</option>
                  <option value="envio_entrada">Envío (recibir productos)</option>
                  <option value="envio_pedido">Envío (pedidos clientes)</option>
                  <option value="otro">Otro</option>
                </select>
              </label>
              <label>
                Monto
                <input
                  type="number"
                  min={MIN_COP}
                  step={1}
                  required
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                />
              </label>
              <label>
                Fecha
                <input
                  type="date"
                  required
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                />
              </label>
            </div>
            <label>
              Descripción
              <input
                required
                value={expenseDesc}
                onChange={(e) => setExpenseDesc(e.target.value)}
                placeholder="Ej. Pago lote pijamas proveedor X"
              />
            </label>
            {expenseType === 'proveedor' && (
              <label>
                Proveedor
                <select
                  value={expenseSupplierId}
                  onChange={(e) => setExpenseSupplierId(e.target.value)}
                >
                  <option value="">—</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              Guardar gasto
            </button>
          </form>

          <h2>Movimientos de vendedores</h2>
          <p className="muted small">
            Abonos, asignaciones, ventas y ajustes del período. Así puedes ver de quién es cada
            movimiento (no solo el total de abonos).
          </p>
          <label className="admin-vendor-picker">
            Filtrar vendedor
            <select
              value={vendorLedgerFilter}
              onChange={(e) => setVendorLedgerFilter(e.target.value)}
            >
              <option value="">Todos</option>
              {vendorOptions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          {filteredVendorLedger.length === 0 ? (
            <p className="muted">Sin movimientos de vendedores en el período.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Vendedor</th>
                    <th>Tipo</th>
                    <th>Descripción</th>
                    <th>Monto</th>
                    <th>Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVendorLedger.map((row) => (
                    <tr key={row.id}>
                      <td>{new Date(row.created_at).toLocaleString('es-CO')}</td>
                      <td>
                        {row.vendor_name}
                        <br />
                        <span className="muted small">{row.vendor_email}</span>
                      </td>
                      <td>{ledgerTypeLabel(row.entry_type)}</td>
                      <td>{row.description ?? '—'}</td>
                      <td>
                        {row.amount < 0 ? '−' : '+'}
                        {formatPrice(Math.abs(row.amount))}
                      </td>
                      <td>{formatPrice(row.balance_after)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h2>Últimos gastos</h2>
          {report.recent_expenses.length === 0 ? (
            <p className="muted">Sin gastos registrados.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Tipo</th>
                    <th>Descripción</th>
                    <th>Monto</th>
                  </tr>
                </thead>
                <tbody>
                  {report.recent_expenses.map((ex) => (
                    <tr key={ex.id}>
                      <td>{ex.expense_date}</td>
                      <td>{expenseTypeLabel(ex.expense_type)}</td>
                      <td>
                        {ex.description}
                        {ex.supplier_name ? ` (${ex.supplier_name})` : ''}
                      </td>
                      <td>{formatPrice(ex.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      </>
      )}
    </div>
  )
}
