import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { variantOptionLabel } from '@/lib/variants'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  fetchInventoryMovements,
  movementSummary,
  type InventoryMovement,
} from '@/lib/inventoryControl'

export function VendorMovementsPage() {
  const { session } = useAuth()
  const userId = session?.user?.id
  const [movements, setMovements] = useState<InventoryMovement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchInventoryMovements(80)
      .then(setMovements)
      .catch((err) => setError(formatSupabaseError(err)))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div>
      <div className="section-header">
        <h1>Movimientos de inventario</h1>
        <Link to="/admin/inventario" className="btn btn-ghost">
          Mi inventario
        </Link>
      </div>

      <p className="muted">
        Historial de transferencias que te afectan: cuando el administrador mueve productos hacia ti,
        desde tu inventario, o hacia la tienda virtual.
      </p>

      {error && <p className="error-text admin-alert">{error}</p>}
      {loading && <p className="muted">Cargando…</p>}

      {!loading && movements.length === 0 && (
        <p className="muted">No hay movimientos registrados que te involucren.</p>
      )}

      {!loading && movements.length > 0 && (
        <div className="admin-order-list">
          {movements.map((m) => {
            const received = m.to_location === 'vendor' && m.to_vendor_id === userId
            const sent = m.from_location === 'vendor' && m.from_vendor_id === userId
            return (
              <article key={m.id} className="admin-card">
                <div className="admin-order-head">
                  <div>
                    <strong>{m.product_name}</strong>
                    {(m.size_label || m.color_label) && (
                      <p className="muted small">
                        {variantOptionLabel({
                          size_label: m.size_label,
                          color_label: m.color_label,
                        } as { size_label: string; color_label: string })}
                      </p>
                    )}
                  </div>
                  <span
                    className={`tag ${received ? 'tag-ok' : sent ? 'tag-warn' : 'tag-muted'}`}
                  >
                    {received
                      ? `+${m.quantity} recibidas`
                      : sent
                        ? `−${m.quantity} salidas`
                        : `${m.quantity} uds.`}
                  </span>
                </div>
                <p className="muted small">{new Date(m.created_at).toLocaleString('es-CO')}</p>
                <p>{movementSummary(m)}</p>
                {m.notes && <p className="muted small">Nota: {m.notes}</p>}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
