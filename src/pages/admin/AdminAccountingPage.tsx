import { useEffect, useState, type FormEvent } from 'react'
import { AdminPeriodClosuresPanel } from '@/components/AdminPeriodClosuresPanel'
import { IconButton } from '@/components/IconButton'
import { formatPrice, MIN_COP, parseOptionalCop } from '@/lib/format'
import { formatSupabaseError } from '@/lib/supabaseError'
import { fetchSuppliers } from '@/lib/suppliers'
import {
  createBusinessExpense,
  expenseTypeLabel,
  fetchAccountingReport,
  netProfit,
  operatingExpenses,
  owedToMe,
  supplierPayments,
  totalSales,
  type AccountingGroupBy,
  type AccountingReport,
  type ExpenseType,
} from '@/lib/accounting'
import {
  fetchVendorLedgerForAccounting,
  ledgerTypeLabel,
  type VendorAccountingLedgerEntry,
} from '@/lib/vendorWallet'
import {
  fetchInventoryValuation,
  type InventoryValuation,
} from '@/lib/inventoryControl'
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
  const [inventoryValue, setInventoryValue] = useState<InventoryValuation | null>(null)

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
      try {
        setInventoryValue(await fetchInventoryValuation())
      } catch {
        setInventoryValue(null)
      }
    } catch (err) {
      setError(formatSupabaseError(err))
      setReport(null)
      setVendorLedger([])
      setInventoryValue(null)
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
        Ventas, pagos a proveedores, gastos del negocio, lo que te deben y la ganancia después de
        esos descuentos. Los abonos (plata recibida) no se cuentan como venta nueva.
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
              <p className="muted small">Ventas</p>
              <p className="admin-wallet-balance">{formatPrice(totalSales(summary))}</p>
            </div>
            <div>
              <p className="muted small">Pagos a proveedores</p>
              <p className="admin-wallet-balance">
                {formatPrice(supplierPayments(summary, report.expenses_by_type))}
              </p>
            </div>
            <div>
              <p className="muted small">Gastos del negocio</p>
              <p className="admin-wallet-balance">
                {formatPrice(operatingExpenses(summary, report.expenses_by_type))}
              </p>
            </div>
            <div>
              <p className="muted small">Me deben</p>
              <p className="admin-wallet-balance">{formatPrice(owedToMe(summary))}</p>
            </div>
            <div>
              <p className="muted small">Ganancia neta</p>
              <p
                className={`admin-wallet-balance ${
                  netProfit(summary, report.expenses_by_type) >= 0 ? 'text-ok' : ''
                }`}
              >
                {formatPrice(netProfit(summary, report.expenses_by_type))}
              </p>
            </div>
          </div>
          <p className="muted small" style={{ marginTop: '-0.75rem', marginBottom: '1.25rem' }}>
            Ganancia neta = ventas − pagos a proveedores − gastos del negocio. Me deben:{' '}
            clientes {formatPrice(summary.customer_debt)} + vendedores{' '}
            {formatPrice(summary.vendor_debt)}. Los abonos de cartera no cuentan como venta nueva.
          </p>

          <div className="admin-vendor-panels">
            <div className="admin-card">
              <h2>Ventas del período</h2>
              <ul className="accounting-breakdown">
                <li>
                  <span>Tienda online</span>
                  <strong>{formatPrice(summary.online_sales)}</strong>
                </li>
                <li>
                  <span>Ventas físicas de contado</span>
                  <strong>{formatPrice(summary.retail_cash)}</strong>
                </li>
                <li>
                  <span>Ventas físicas a crédito</span>
                  <strong>{formatPrice(summary.retail_credit ?? 0)}</strong>
                </li>
                <li>
                  <span>Ventas confirmadas de vendedores</span>
                  <strong>{formatPrice(summary.vendor_sales_confirmed ?? 0)}</strong>
                </li>
                <li>
                  <span>Total vendido</span>
                  <strong>{formatPrice(totalSales(summary))}</strong>
                </li>
              </ul>
            </div>

            <div className="admin-card">
              <h2>Plata recibida (no es venta nueva)</h2>
              <ul className="accounting-breakdown">
                <li>
                  <span>Abonos de clientes</span>
                  <strong>{formatPrice(summary.customer_payments)}</strong>
                </li>
                <li>
                  <span>Abonos de vendedores</span>
                  <strong>{formatPrice(summary.vendor_payments)}</strong>
                </li>
              </ul>
            </div>

            <div className="admin-card">
              <h2>Proveedores y gastos</h2>
              <ul className="accounting-breakdown">
                <li>
                  <span>Pagos a proveedores / mercancía</span>
                  <strong>
                    {formatPrice(supplierPayments(summary, report.expenses_by_type))}
                  </strong>
                </li>
                <li>
                  <span>Gastos del negocio</span>
                  <strong>
                    {formatPrice(operatingExpenses(summary, report.expenses_by_type))}
                  </strong>
                </li>
                <li>
                  <span>Ganancia neta</span>
                  <strong>
                    {formatPrice(netProfit(summary, report.expenses_by_type))}
                  </strong>
                </li>
              </ul>
            </div>

            <div className="admin-card">
              <h2>Me deben</h2>
              <ul className="accounting-breakdown">
                <li>
                  <span>Clientes</span>
                  <strong>{formatPrice(summary.customer_debt)}</strong>
                </li>
                <li>
                  <span>Vendedores</span>
                  <strong>{formatPrice(summary.vendor_debt)}</strong>
                </li>
                <li>
                  <span>Total</span>
                  <strong>{formatPrice(owedToMe(summary))}</strong>
                </li>
              </ul>
            </div>

            <div className="admin-card">
              <h2>Mercancía por bodega</h2>
              <p className="muted small">
                Saldo actual valorado al precio de compra. No depende del filtro de fechas.
              </p>
              {!inventoryValue ? (
                <p className="muted">No se pudo calcular el valor de inventario.</p>
              ) : (
                <ul className="accounting-breakdown">
                  {inventoryValue.warehouses.map((w) => (
                    <li key={w.warehouse_id}>
                      <span>
                        {w.name}
                        <span className="muted"> · {w.quantity} uds.</span>
                      </span>
                      <strong>{formatPrice(w.value)}</strong>
                    </li>
                  ))}
                  <li>
                    <span>
                      En vendedores
                      <span className="muted"> · {inventoryValue.vendors.quantity} uds.</span>
                    </span>
                    <strong>{formatPrice(inventoryValue.vendors.value)}</strong>
                  </li>
                  <li>
                    <span>Total mercancía</span>
                    <strong>{formatPrice(inventoryValue.total_value)}</strong>
                  </li>
                </ul>
              )}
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
            <IconButton
              type="submit"
              icon="save"
              variant="primary"
              label={submitting ? 'Guardando…' : 'Guardar gasto'}
              busy={submitting}
              disabled={submitting}
            />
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
