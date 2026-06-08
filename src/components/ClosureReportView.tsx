import { formatPrice } from '@/lib/format'
import { expenseTypeLabel, type ClosureSnapshot, type ExpenseType } from '@/lib/accounting'

interface ClosureReportViewProps {
  snapshot: ClosureSnapshot
  title?: string
}

export function ClosureReportView({ snapshot, title }: ClosureReportViewProps) {
  const activity = snapshot.period_activity
  const carry = snapshot.carryover
  const closing = snapshot.closing_balances
  const pending = snapshot.pending_at_period_end

  return (
    <div className="closure-report">
      {title && <h2>{title}</h2>}
      <p className="muted small">
        Período: {snapshot.period.label} ({snapshot.period.start} → {snapshot.period.end})
      </p>

      <div className="admin-wallet-summary accounting-summary">
        <div>
          <p className="muted small">Ingresos del período</p>
          <p className="admin-wallet-balance">{formatPrice(activity.income_total)}</p>
        </div>
        <div>
          <p className="muted small">Gastos</p>
          <p className="admin-wallet-balance">{formatPrice(activity.expenses_total)}</p>
        </div>
        <div>
          <p className="muted small">Resultado</p>
          <p className={`admin-wallet-balance ${activity.net_result >= 0 ? 'text-ok' : ''}`}>
            {formatPrice(activity.net_result)}
          </p>
        </div>
      </div>

      <div className="admin-card" style={{ marginBottom: '1rem' }}>
        <h3>Cartera al inicio (arrastre período anterior)</h3>
        <p className="muted small">{carry.note}</p>
        <ul className="accounting-breakdown">
          <li>
            <span>Clientes</span>
            <strong>{formatPrice(carry.customer_debt_opening)}</strong>
          </li>
          <li>
            <span>Vendedores</span>
            <strong>{formatPrice(carry.vendor_debt_opening)}</strong>
          </li>
        </ul>
      </div>

      <div className="admin-vendor-panels">
        <div className="admin-card">
          <h3>Actividad del período</h3>
          <ul className="accounting-breakdown">
            <li>
              <span>Tienda online</span>
              <strong>{formatPrice(activity.online_sales)}</strong>
            </li>
            <li>
              <span>Ventas físicas contado</span>
              <strong>{formatPrice(activity.retail_cash)}</strong>
            </li>
            <li>
              <span>Abonos clientes</span>
              <strong>{formatPrice(activity.customer_payments)}</strong>
            </li>
            <li>
              <span>Abonos vendedores</span>
              <strong>{formatPrice(activity.vendor_payments)}</strong>
            </li>
            <li>
              <span>Nuevo crédito clientes</span>
              <strong>{formatPrice(activity.new_customer_credit)}</strong>
            </li>
          </ul>
        </div>
        <div className="admin-card">
          <h3>Cartera al cierre</h3>
          <p className="muted small">{pending.note}</p>
          <ul className="accounting-breakdown">
            <li>
              <span>Deuda clientes (pasa al siguiente período)</span>
              <strong>{formatPrice(closing.customer_debt)}</strong>
            </li>
            <li>
              <span>Deuda vendedores (pasa al siguiente período)</span>
              <strong>{formatPrice(closing.vendor_debt)}</strong>
            </li>
          </ul>
        </div>
      </div>

      {snapshot.vendor_performance.length > 0 && (
        <>
          <h3>Ventas por vendedor</h3>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Vendedor</th>
                  <th>Confirmadas</th>
                  <th>Apartados</th>
                  <th>Total confirmado</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.vendor_performance.map((v) => (
                  <tr key={v.vendor_id}>
                    <td>{v.vendor_name}</td>
                    <td>{v.sales_confirmed}</td>
                    <td>{v.sales_apartado}</td>
                    <td>{formatPrice(v.total_confirmed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {(pending.customer_credits?.length > 0 || pending.vendor_apartados?.length > 0) && (
        <div className="admin-vendor-panels">
          {pending.customer_credits?.length > 0 && (
            <div className="admin-card">
              <h3>Créditos clientes pendientes</h3>
              <ul className="accounting-breakdown">
                {pending.customer_credits.map((c, i) => (
                  <li key={i}>
                    <span>
                      {c.customer_name} ({c.sale_date})
                    </span>
                    <strong>{formatPrice(c.pending)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {pending.vendor_apartados?.length > 0 && (
            <div className="admin-card">
              <h3>Apartados vendedores pendientes</h3>
              <ul className="accounting-breakdown">
                {pending.vendor_apartados.map((v, i) => (
                  <li key={i}>
                    <span>
                      {v.vendor_name} ({v.sale_date})
                    </span>
                    <strong>{formatPrice(v.total)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {snapshot.expenses_by_type.length > 0 && (
        <>
          <h3>Gastos por tipo</h3>
          <ul className="accounting-breakdown">
            {snapshot.expenses_by_type.map((e) => (
              <li key={e.expense_type}>
                <span>{expenseTypeLabel(e.expense_type as ExpenseType)}</span>
                <strong>{formatPrice(e.total)}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
