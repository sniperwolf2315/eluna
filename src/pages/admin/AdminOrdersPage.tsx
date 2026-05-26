import { useEffect, useState } from 'react'
import { OrderStatusBadge } from '@/components/OrderStatusBadge'
import { formatPrice } from '@/lib/format'
import { fetchAllOrders } from '@/lib/orders'
import { updateOrderStatusAdmin } from '@/lib/admin'
import { formatSupabaseError } from '@/lib/supabaseError'
import type { Order, OrderStatus } from '@/types/database'

const statuses: OrderStatus[] = [
  'pendiente',
  'pagado',
  'enviado',
  'entregado',
  'cancelado',
]

function formatShippingLocation(order: Order): string {
  const municipality = order.shipping_municipality ?? order.shipping_city
  if (order.shipping_department) {
    return `${municipality}, ${order.shipping_department}`
  }
  return municipality
}

export function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  function load() {
    setLoading(true)
    setError(null)
    fetchAllOrders()
      .then(setOrders)
      .catch((err) => setError(`Error al cargar pedidos. ${formatSupabaseError(err)}`))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
  }, [])

  async function changeStatus(orderId: string, status: OrderStatus) {
    try {
      await updateOrderStatusAdmin(orderId, status)
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status } : o))
      )
    } catch (err) {
      alert(`No se pudo actualizar el estado. ${formatSupabaseError(err)}`)
    }
  }

  return (
    <div>
      <h1>Pedidos</h1>
      <p className="muted small">
        <button type="button" className="btn btn-ghost" onClick={load} disabled={loading}>
          Actualizar
        </button>
      </p>
      {loading && <p className="muted">Cargando…</p>}
      {error && <p className="error-text">{error}</p>}
      {!loading && orders.length === 0 && (
        <p className="muted">No hay pedidos aún.</p>
      )}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Cliente</th>
              <th>Envío</th>
              <th>Total</th>
              <th>Estado</th>
              <th>Cambiar</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id}>
                <td>{new Date(order.created_at).toLocaleDateString('es-CO')}</td>
                <td>
                  <strong>{order.customer_name}</strong>
                  <br />
                  <span className="muted small">{order.customer_email}</span>
                  {order.customer_phone && (
                    <>
                      <br />
                      <span className="muted small">{order.customer_phone}</span>
                    </>
                  )}
                </td>
                <td>
                  <strong>{formatShippingLocation(order)}</strong>
                  <br />
                  <span className="muted small">{order.shipping_address}</span>
                  {order.shipping_notes && (
                    <>
                      <br />
                      <span className="muted small">Notas: {order.shipping_notes}</span>
                    </>
                  )}
                </td>
                <td>
                  {formatPrice(order.total)}
                  {(order.shipping_cost ?? 0) > 0 && (
                    <span className="muted small">
                      <br />
                      Envío {formatPrice(order.shipping_cost!)}
                    </span>
                  )}
                </td>
                <td>
                  <OrderStatusBadge status={order.status} />
                </td>
                <td>
                  <select
                    value={order.status}
                    onChange={(e) =>
                      changeStatus(order.id, e.target.value as OrderStatus)
                    }
                  >
                    {statuses.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
