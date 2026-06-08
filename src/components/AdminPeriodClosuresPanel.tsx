import { useCallback, useEffect, useState } from 'react'
import { ClosureReportView } from '@/components/ClosureReportView'
import { formatPrice } from '@/lib/format'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  createPeriodClosure,
  getPeriodClosure,
  lastDayOfMonth,
  lastSundayDate,
  listPeriodClosures,
  previewPeriodClosure,
  type ClosureListItem,
  type ClosureSnapshot,
  type ClosureType,
} from '@/lib/accounting'

function isSunday(iso: string): boolean {
  return new Date(iso + 'T12:00:00').getDay() === 0
}

interface AdminPeriodClosuresPanelProps {
  type: ClosureType
  onMessage?: (msg: { error?: string; success?: string }) => void
}

export function AdminPeriodClosuresPanel({ type, onMessage }: AdminPeriodClosuresPanelProps) {
  const [closures, setClosures] = useState<ClosureListItem[]>([])
  const [periodEnd, setPeriodEnd] = useState(
    type === 'weekly' ? lastSundayDate() : lastDayOfMonth()
  )
  const [preview, setPreview] = useState<{
    period_label: string
    already_closed: boolean
    snapshot: ClosureSnapshot
  } | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detailSnapshot, setDetailSnapshot] = useState<ClosureSnapshot | null>(null)
  const [detailLabel, setDetailLabel] = useState('')
  const [loadingList, setLoadingList] = useState(true)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const setMessages = useCallback(
    (err: string | null, success?: string) => {
      setError(err)
      onMessage?.({ error: err ?? undefined, success })
    },
    [onMessage]
  )

  async function loadList() {
    setLoadingList(true)
    try {
      const rows = await listPeriodClosures(type)
      setClosures(rows)
    } catch (err) {
      setMessages(formatSupabaseError(err))
    } finally {
      setLoadingList(false)
    }
  }

  async function loadPreview(end: string) {
    if (type === 'weekly' && !isSunday(end)) {
      setPreview(null)
      return
    }
    setLoadingPreview(true)
    setError(null)
    try {
      const data = await previewPeriodClosure(type, end)
      setPreview({
        period_label: data.period_label,
        already_closed: data.already_closed,
        snapshot: data.snapshot,
      })
    } catch (err) {
      setMessages(formatSupabaseError(err))
      setPreview(null)
    } finally {
      setLoadingPreview(false)
    }
  }

  async function openDetail(id: string) {
    setSelectedId(id)
    setLoadingDetail(true)
    setDetailSnapshot(null)
    try {
      const row = await getPeriodClosure(id)
      setDetailSnapshot(row.snapshot)
      setDetailLabel(row.period_label)
    } catch (err) {
      setMessages(formatSupabaseError(err))
      setSelectedId(null)
    } finally {
      setLoadingDetail(false)
    }
  }

  useEffect(() => {
    loadList()
  }, [type])

  useEffect(() => {
    loadPreview(periodEnd)
  }, [type, periodEnd])

  async function handleCreate() {
    if (type === 'weekly' && !isSunday(periodEnd)) {
      setMessages('El cierre semanal debe cerrarse en un domingo.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const result = await createPeriodClosure(type, periodEnd)
      setMessages(null, `Cierre guardado: ${result.period_label}`)
      await loadList()
      await loadPreview(periodEnd)
      setSelectedId(result.id)
      setDetailSnapshot(result.snapshot)
      setDetailLabel(result.period_label)
    } catch (err) {
      setMessages(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  const weeklyInvalid = type === 'weekly' && !isSunday(periodEnd)

  return (
    <div className="period-closures-panel">
      <p className="muted">
        {type === 'weekly'
          ? 'Genera un informe cada domingo (lunes a domingo). Las deudas pendientes quedan registradas como cartera del período anterior.'
          : 'Genera el cierre del mes calendario. Las deudas y pendientes se arrastran al mes siguiente.'}
      </p>

      <div className="admin-card admin-filter-form" style={{ marginBottom: '1rem' }}>
        <h2>Generar cierre</h2>
        <div className="form-row">
          <label>
            {type === 'weekly' ? 'Fin de semana (domingo)' : 'Mes (cualquier día del mes)'}
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
            />
          </label>
          {weeklyInvalid && (
            <p className="error-text small">Selecciona un domingo para el cierre semanal.</p>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={
              submitting || loadingPreview || weeklyInvalid || preview?.already_closed === true
            }
            onClick={handleCreate}
          >
            {preview?.already_closed ? 'Ya cerrado' : submitting ? 'Guardando…' : 'Generar cierre'}
          </button>
        </div>
      </div>

      {error && <p className="error-text admin-alert">{error}</p>}
      {loadingPreview && <p className="muted">Calculando vista previa…</p>}

      {preview && !weeklyInvalid && (
        <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
          <h2>
            Vista previa — {preview.period_label}
            {preview.already_closed && (
              <span className="muted small" style={{ marginLeft: '0.5rem' }}>
                (ya guardado)
              </span>
            )}
          </h2>
          <ClosureReportView snapshot={preview.snapshot} />
        </div>
      )}

      <h2>Historial de cierres {type === 'weekly' ? 'semanales' : 'mensuales'}</h2>
      {loadingList && <p className="muted">Cargando historial…</p>}
      {!loadingList && closures.length === 0 && (
        <p className="muted">Aún no hay cierres guardados.</p>
      )}
      {closures.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Período</th>
                <th>Creado</th>
                <th>Ingresos</th>
                <th>Gastos</th>
                <th>Resultado</th>
                <th>Cartera clientes</th>
                <th>Cartera vendedores</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {closures.map((c) => (
                <tr key={c.id} className={selectedId === c.id ? 'row-selected' : undefined}>
                  <td>{c.period_label}</td>
                  <td>{new Date(c.created_at).toLocaleString('es-CO')}</td>
                  <td>{formatPrice(c.income_total)}</td>
                  <td>{formatPrice(c.expenses_total)}</td>
                  <td>{formatPrice(c.net_result)}</td>
                  <td>{formatPrice(c.customer_debt)}</td>
                  <td>{formatPrice(c.vendor_debt)}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => openDetail(c.id)}
                    >
                      Ver informe
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedId && (
        <div className="admin-card" style={{ marginTop: '1.5rem' }}>
          {loadingDetail ? (
            <p className="muted">Cargando informe…</p>
          ) : detailSnapshot ? (
            <ClosureReportView snapshot={detailSnapshot} title={`Informe — ${detailLabel}`} />
          ) : null}
        </div>
      )}
    </div>
  )
}
