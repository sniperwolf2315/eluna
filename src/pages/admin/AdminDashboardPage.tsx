import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { GroupedBarChart } from '@/components/GroupedBarChart'
import { formatPrice } from '@/lib/format'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  deltaLabel,
  fetchAdminDashboard,
  isCashOverspent,
  percentDelta,
  type DashboardPayload,
  type DashboardPeriod,
} from '@/lib/dashboard'

function formatDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  return d.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric' })
}

function formatWeek(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })
}

function Delta({ current, previous }: { current: number; previous: number }) {
  const pct = percentDelta(current, previous) ?? 0
  const cls = pct > 0.5 ? 'text-ok' : pct < -0.5 ? 'dashboard-delta-down' : 'muted'
  return <p className={`muted small ${cls}`}>{deltaLabel(current, previous)}</p>
}

function PeriodCard({
  title,
  period,
  compare,
}: {
  title: string
  period: DashboardPeriod
  compare: DashboardPeriod
}) {
  const overspent = isCashOverspent(period)
  return (
    <div className={`admin-card ${overspent ? 'dashboard-cash-alert' : ''}`}>
      <h2>{title}</h2>
      <p className="muted small">
        {period.from === period.to ? period.from : `${period.from} → ${period.to}`}
      </p>
      <p className="admin-wallet-balance">{formatPrice(period.sales)}</p>
      <Delta current={period.sales} previous={compare.sales} />
      {overspent && (
        <p className="dashboard-delta-down small">
          Caja en rojo: los gastos superan los ingresos.
        </p>
      )}
      <ul className="accounting-breakdown">
        <li>
          <span>Ingresos de caja</span>
          <strong>{formatPrice(period.income)}</strong>
        </li>
        <li>
          <span>Gastos</span>
          <strong className={overspent ? 'dashboard-delta-down' : undefined}>
            {formatPrice(period.expenses)}
          </strong>
        </li>
        <li>
          <span>Costo mercancía</span>
          <strong>{formatPrice(period.cogs)}</strong>
        </li>
        <li>
          <span>Ganancia bruta</span>
          <strong className={period.gross_profit >= 0 ? 'text-ok' : 'dashboard-delta-down'}>
            {formatPrice(period.gross_profit)}
          </strong>
        </li>
        <li>
          <span>Ganancia neta</span>
          <strong className={period.net_profit >= 0 ? 'text-ok' : 'dashboard-delta-down'}>
            {formatPrice(period.net_profit)}
          </strong>
        </li>
        <li>
          <span>Tickets de venta</span>
          <strong>{period.tickets}</strong>
        </li>
      </ul>
    </div>
  )
}

function buildInsights(data: DashboardPayload): string[] {
  const notes: string[] = []
  const dayPct = percentDelta(data.today.sales, data.yesterday.sales) ?? 0
  if (data.today.sales === 0 && data.yesterday.sales === 0) {
    notes.push('Hoy todavía no hay ventas. Revisa inventario y vendedores si el día ya avanzó.')
  } else if (dayPct >= 10) {
    notes.push(`Hoy las ventas van ${dayPct.toFixed(0)}% por encima de ayer. Conviene reforzar stock de lo que más salió.`)
  } else if (dayPct <= -10) {
    notes.push(`Hoy vas ${Math.abs(dayPct).toFixed(0)}% debajo de ayer. Revisa apartados, vitrina y seguimiento a vendedores.`)
  }

  const weekPct = percentDelta(data.week.sales, data.prev_week.sales) ?? 0
  if (weekPct <= -15) {
    notes.push(`Esta semana (lun–hoy) está ${Math.abs(weekPct).toFixed(0)}% más baja que la anterior en los mismos días.`)
  } else if (weekPct >= 15) {
    notes.push(`Esta semana supera en ${weekPct.toFixed(0)}% a la semana pasada en el mismo tramo.`)
  }

  const monthPct = percentDelta(data.month.sales, data.prev_month.sales) ?? 0
  if (monthPct <= -10) {
    notes.push(`El mes, a esta misma fecha, va ${Math.abs(monthPct).toFixed(0)}% debajo del mes pasado.`)
  } else if (monthPct >= 10) {
    notes.push(`El mes lleva ${monthPct.toFixed(0)}% más ventas que el mes pasado a la misma altura.`)
  }

  if (isCashOverspent(data.today)) {
    notes.push('Hoy la caja va en rojo: los gastos superan lo que ya ingresó. Evita nuevos gastos hasta recaudo o venta de contado.')
  }
  if (isCashOverspent(data.week)) {
    notes.push('Esta semana los gastos superan los ingresos de caja. Prioriza cobros y detén compras no urgentes.')
  }
  if (isCashOverspent(data.month)) {
    notes.push('En el mes los gastos superan los ingresos. Revisa pagos a proveedores y gastos operativos antes de reponer.')
  }

  const owed = Number(data.debts.customer) + Number(data.debts.vendor)
  if (owed > 0) {
    notes.push(`Te deben ${formatPrice(owed)} (clientes ${formatPrice(data.debts.customer)} + vendedores ${formatPrice(data.debts.vendor)}). Prioriza recaudo.`)
  }

  if (data.stock.zero_variants > 0) {
    notes.push(`${data.stock.zero_variants} combinaciones de talla/color están en 0. Evita vender lo que no hay.`)
  }
  if (data.stock.low_variants > 0) {
    notes.push(`${data.stock.low_variants} variantes tienen 1 o 2 unidades. Programa reposición.`)
  }

  if (notes.length === 0) {
    notes.push('Sin alertas fuertes: el movimiento está estable frente a los períodos anteriores.')
  }
  return notes
}

export function AdminDashboardPage() {
  const [data, setData] = useState<DashboardPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      setData(await fetchAdminDashboard())
    } catch (err) {
      setError(formatSupabaseError(err))
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const insights = useMemo(() => (data ? buildInsights(data) : []), [data])

  const dailyLabels = data?.daily.map((p) => formatDay(p.from)) ?? []
  const weeklyLabels = data?.weekly.map((p) => formatWeek(p.from)) ?? []

  return (
    <div className="dashboard">
      <div className="section-header">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">
            Movimiento diario, semanal y mensual para decidir con números, no a ojo.
            {data ? ` Corte: ${data.as_of} (${data.timezone}).` : ''}
          </p>
        </div>
        <div className="dashboard-toolbar">
          <button type="button" className="btn btn-ghost" onClick={load} disabled={loading}>
            Actualizar
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => window.print()}>
            Imprimir informe
          </button>
        </div>
      </div>

      {error && <p className="error-text admin-alert">{error}</p>}
      {loading && <p className="muted">Cargando indicadores…</p>}

      {data && (
        <>
          <div
            className={`admin-wallet-summary accounting-summary ${isCashOverspent(data.today) ? 'dashboard-cash-alert' : ''}`}
          >
            <div>
              <p className="muted small">Ventas hoy</p>
              <p className="admin-wallet-balance">{formatPrice(data.today.sales)}</p>
              <Delta current={data.today.sales} previous={data.yesterday.sales} />
            </div>
            <div>
              <p className="muted small">Ingresos de caja hoy</p>
              <p
                className={`admin-wallet-balance ${isCashOverspent(data.today) ? 'dashboard-delta-down' : ''}`}
              >
                {formatPrice(data.today.income)}
              </p>
              <p className={`muted small ${isCashOverspent(data.today) ? 'dashboard-delta-down' : ''}`}>
                Gastos {formatPrice(data.today.expenses)}
              </p>
            </div>
            <div>
              <p className="muted small">Ganancia bruta hoy</p>
              <p
                className={`admin-wallet-balance ${data.today.gross_profit >= 0 ? 'text-ok' : 'dashboard-delta-down'}`}
              >
                {formatPrice(data.today.gross_profit)}
              </p>
              <p className="muted small">Ventas − costo de mercancía</p>
            </div>
            <div>
              <p className="muted small">Ganancia neta hoy</p>
              <p
                className={`admin-wallet-balance ${data.today.net_profit >= 0 ? 'text-ok' : 'dashboard-delta-down'}`}
              >
                {formatPrice(data.today.net_profit)}
              </p>
              <p className="muted small">Bruta − gastos del negocio</p>
            </div>
            <div>
              <p className="muted small">Me deben</p>
              <p className="admin-wallet-balance">
                {formatPrice(Number(data.debts.customer) + Number(data.debts.vendor))}
              </p>
              <p className="muted small">
                Clientes {formatPrice(data.debts.customer)} · Vendedores{' '}
                {formatPrice(data.debts.vendor)}
              </p>
            </div>
          </div>

          <section className="admin-card dashboard-insights">
            <h2>Para decidir ahora</h2>
            <ul>
              {insights.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            <p className="muted small">
              Ganancia bruta = ventas − costo de la mercancía. Ganancia neta = bruta − gastos del
              negocio. La caja se pone en rojo si los gastos superan los ingresos (contado + abonos),
              para no gastar más de lo que entra.
            </p>
          </section>

          <div className="admin-card dashboard-report">
            <h2>Comparativa gerencial</h2>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Periodo</th>
                    <th>Ingresos caja</th>
                    <th>Gastos</th>
                    <th>Bruta</th>
                    <th>Neta</th>
                    <th>Caja</th>
                    <th>Vs anterior</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { label: 'Hoy vs ayer', current: data.today, previous: data.yesterday },
                    { label: 'Semana lun–hoy', current: data.week, previous: data.prev_week },
                    { label: 'Mes 1–hoy', current: data.month, previous: data.prev_month },
                    { label: 'Últimos 7 días', current: data.last_7, previous: data.prev_7 },
                  ].map((row) => (
                    <tr key={row.label} className={isCashOverspent(row.current) ? 'dashboard-overspent' : undefined}>
                      <td>{row.label}</td>
                      <td>{formatPrice(row.current.income)}</td>
                      <td>{formatPrice(row.current.expenses)}</td>
                      <td className={row.current.gross_profit >= 0 ? 'text-ok' : 'dashboard-delta-down'}>
                        {formatPrice(row.current.gross_profit)}
                      </td>
                      <td className={row.current.net_profit >= 0 ? 'text-ok' : 'dashboard-delta-down'}>
                        {formatPrice(row.current.net_profit)}
                      </td>
                      <td className={isCashOverspent(row.current) ? 'dashboard-delta-down' : 'text-ok'}>
                        {isCashOverspent(row.current) ? 'En rojo' : 'OK'}
                      </td>
                      <td>{deltaLabel(row.current.sales, row.previous.sales)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="admin-vendor-panels">
            <PeriodCard title="Esta semana (lun–hoy)" period={data.week} compare={data.prev_week} />
            <PeriodCard title="Este mes (1–hoy)" period={data.month} compare={data.prev_month} />
            <PeriodCard title="Últimos 7 días" period={data.last_7} compare={data.prev_7} />
          </div>

          <div className="admin-vendor-panels">
            <div className="admin-card">
              <h2>Ventas vs gastos · 14 días</h2>
              <GroupedBarChart
                labels={dailyLabels}
                series={[
                  { label: 'Ventas', values: data.daily.map((p) => Number(p.sales)), color: '#c9a46a' },
                  { label: 'Gastos', values: data.daily.map((p) => Number(p.expenses)), color: '#8d7663' },
                ]}
              />
              <p className="muted small">Dorado: ventas. Taupe: gastos.</p>
            </div>
            <div className="admin-card">
              <h2>Ventas por semana</h2>
              <GroupedBarChart
                labels={weeklyLabels}
                series={[
                  {
                    label: 'Ventas',
                    values: data.weekly.map((p) => Number(p.sales)),
                    color: '#d9b8a7',
                  },
                  {
                    label: 'Ganancia neta',
                    values: data.weekly.map((p) => Number(p.net_profit)),
                    color: '#c9a46a',
                  },
                ]}
              />
              <p className="muted small">Cada barra inicia el lunes. La última semana va hasta hoy.</p>
            </div>
          </div>

          <div className="admin-card dashboard-report">
            <h2>Informe diario · últimos 14 días</h2>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Día</th>
                    <th>Ingresos</th>
                    <th>Gastos</th>
                    <th>Costo</th>
                    <th>Bruta</th>
                    <th>Neta</th>
                  </tr>
                </thead>
                <tbody>
                  {[...data.daily].reverse().map((day) => (
                    <tr key={day.from} className={isCashOverspent(day) ? 'dashboard-overspent' : undefined}>
                      <td>{formatDay(day.from)}</td>
                      <td>{formatPrice(day.income)}</td>
                      <td className={isCashOverspent(day) ? 'dashboard-delta-down' : undefined}>
                        {formatPrice(day.expenses)}
                      </td>
                      <td>{formatPrice(day.cogs)}</td>
                      <td className={day.gross_profit >= 0 ? 'text-ok' : 'dashboard-delta-down'}>
                        {formatPrice(day.gross_profit)}
                      </td>
                      <td className={day.net_profit >= 0 ? 'text-ok' : 'dashboard-delta-down'}>
                        {formatPrice(day.net_profit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="admin-card dashboard-report">
            <h2>Histórico de caja semanal (lun–dom cerradas)</h2>
            <p className="muted small">
              Cada semana terminada se guarda sola para que compares ingresos vs gastos y no se te
              vaya la caja. Rojo = gastaste más de lo que entró.
            </p>
            {data.cash_weeks.length === 0 ? (
              <p className="muted">Aún no hay una semana completa para historial.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Semana</th>
                      <th>Ingresos</th>
                      <th>Gastos</th>
                      <th>Costo</th>
                      <th>Bruta</th>
                      <th>Neta</th>
                      <th>Caja</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...data.cash_weeks].reverse().map((week) => (
                      <tr
                        key={week.from}
                        className={isCashOverspent(week) ? 'dashboard-overspent' : undefined}
                      >
                        <td>
                          {formatWeek(week.from)}
                          {week.from !== week.to ? ` → ${formatWeek(week.to)}` : ''}
                        </td>
                        <td>{formatPrice(week.income)}</td>
                        <td>{formatPrice(week.expenses)}</td>
                        <td>{formatPrice(week.cogs)}</td>
                        <td className={week.gross_profit >= 0 ? 'text-ok' : 'dashboard-delta-down'}>
                          {formatPrice(week.gross_profit)}
                        </td>
                        <td className={week.net_profit >= 0 ? 'text-ok' : 'dashboard-delta-down'}>
                          {formatPrice(week.net_profit)}
                        </td>
                        <td className={isCashOverspent(week) ? 'dashboard-delta-down' : 'text-ok'}>
                          {isCashOverspent(week) ? 'En rojo' : 'OK'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="admin-card dashboard-report">
            <h2>Informe semanal · 8 semanas</h2>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Semana (lun)</th>
                    <th>Ingresos</th>
                    <th>Gastos</th>
                    <th>Bruta</th>
                    <th>Neta</th>
                    <th>Caja</th>
                  </tr>
                </thead>
                <tbody>
                  {[...data.weekly].reverse().map((week) => (
                    <tr
                      key={week.from}
                      className={isCashOverspent(week) ? 'dashboard-overspent' : undefined}
                    >
                      <td>
                        {formatWeek(week.from)}
                        {week.from !== week.to ? ` → ${formatWeek(week.to)}` : ''}
                      </td>
                      <td>{formatPrice(week.income)}</td>
                      <td>{formatPrice(week.expenses)}</td>
                      <td className={week.gross_profit >= 0 ? 'text-ok' : 'dashboard-delta-down'}>
                        {formatPrice(week.gross_profit)}
                      </td>
                      <td className={week.net_profit >= 0 ? 'text-ok' : 'dashboard-delta-down'}>
                        {formatPrice(week.net_profit)}
                      </td>
                      <td className={isCashOverspent(week) ? 'dashboard-delta-down' : 'text-ok'}>
                        {isCashOverspent(week) ? 'En rojo' : 'OK'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="admin-vendor-panels">
            <div className="admin-card">
              <h2>Canal · mes en curso</h2>
              <ul className="accounting-breakdown">
                <li>
                  <span>Tienda online</span>
                  <strong>{formatPrice(data.month.online_sales)}</strong>
                </li>
                <li>
                  <span>Físicas de contado</span>
                  <strong>{formatPrice(data.month.retail_cash)}</strong>
                </li>
                <li>
                  <span>Físicas a crédito</span>
                  <strong>{formatPrice(data.month.retail_credit)}</strong>
                </li>
                <li>
                  <span>Vendedores confirmados</span>
                  <strong>{formatPrice(data.month.vendor_sales)}</strong>
                </li>
              </ul>
            </div>
            <div className="admin-card">
              <h2>Más vendido este mes · margen</h2>
              {data.top_products.length === 0 ? (
                <p className="muted">Aún no hay ventas en el mes.</p>
              ) : (
                <ul className="accounting-breakdown">
                  {data.top_products.map((row) => (
                    <li key={row.product_name}>
                      <span>
                        {row.product_name}{' '}
                        <span className="muted small">({row.quantity} uds.)</span>
                        <br />
                        <span className="muted small">
                          Costo {formatPrice(row.cogs)} · Bruta {formatPrice(row.gross)}
                        </span>
                      </span>
                      <strong>
                        {formatPrice(row.total)}
                        <span className={row.margin_pct >= 30 ? 'text-ok' : 'dashboard-delta-down'}>
                          {' '}
                          {row.margin_pct.toFixed(0)}%
                        </span>
                      </strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <p className="muted small">
            Detalle de gastos y cierres en{' '}
            <Link to="/admin/contabilidad">Contabilidad</Link>. Pedidos online en{' '}
            <Link to="/admin/pedidos">Pedidos</Link>.
          </p>
        </>
      )}
    </div>
  )
}
