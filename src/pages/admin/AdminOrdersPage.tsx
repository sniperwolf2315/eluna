import { useEffect, useState } from 'react'
import { OrderStatusBadge } from '@/components/OrderStatusBadge'
import { formatPrice } from '@/lib/format'
import { fetchAllOrders } from '@/lib/orders'
import { updateOrderStatusAdmin } from '@/lib/admin'
import type { Order, OrderStatus } from '@/types/database'

const statuses: OrderStatus[] = [
  'pendiente',
  'pagado',
  'enviado',
  'entregado',
  'cancelado',
]

export function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  function load() {
    fetchAllOrders()
      .then(setOrders)
      .catch(() => setError('Error al cargar pedidos.'))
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
    } catch {
      alert('No se pudo actualizar el estado.')
    }
  }

  return (
    <div>
      <h1>Pedidos</h1>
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
                </td>
                <td>{formatPrice(order.total)}</td>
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
