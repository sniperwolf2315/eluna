import { useEffect, useState } from 'react'
import { OrderStatusBadge } from '@/components/OrderStatusBadge'
import { formatPrice } from '@/lib/format'
import { fetchAllOrders } from '@/lib/orders'
import { triggerOrderEmail } from '@/lib/orderEmails'
import { updateOrderStatusAdmin } from '@/lib/admin'
import { isWompiConfigured } from '@/lib/payments'
import { syncWompiOrderPayment } from '@/lib/wompi'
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
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null)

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

  async function changeStatus(order: Order, status: OrderStatus) {
    if (order.status === status) return
    try {
      await updateOrderStatusAdmin(order.id, status)
      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, status } : o))
      )
      try {
        if (status === 'enviado') {
          await triggerOrderEmail('order_shipped', order.id, order.customer_email)
        } else if (status === 'entregado') {
          await triggerOrderEmail('order_delivered', order.id, order.customer_email)
        }
      } catch (mailErr) {
        console.warn('No se pudo enviar correo de estado:', mailErr)
      }
    } catch (err) {
      alert(`No se pudo actualizar el estado. ${formatSupabaseError(err)}`)
    }
  }

  async function verifyWompiPayment(order: Order) {
    const txId = window.prompt(
      'ID de transacción Wompi (comprobante o panel Wompi → Transacciones):',
      ''
    )
    if (!txId?.trim()) return

    setSyncingOrderId(order.id)
    try {
      const result = await syncWompiOrderPayment(
        order.id,
        order.customer_email,
        txId.trim()
      )
      if (result.updated || result.alreadyPaid) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === order.id ? { ...o, status: 'pagado' as const } : o
          )
        )
        alert('Pago confirmado en Wompi.')
      } else {
        alert(
          result.message ??
            (result.status
              ? `Wompi: ${result.status}`
              : result.error ?? 'No se pudo confirmar el pago.')
        )
      }
    } catch (err) {
      alert(`Error al verificar pago. ${formatSupabaseError(err)}`)
    } finally {
      setSyncingOrderId(null)
    }
  }

  const supabaseHost = import.meta.env.VITE_SUPABASE_URL
    ? new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split('.')[0]
    : null
  const wompiWebhookUrl = supabaseHost
    ? `https://${supabaseHost}.supabase.co/functions/v1/wompi-webhook`
    : null

  return (
    <div>
      <h1>Pedidos</h1>
      <p className="muted small">
        <button type="button" className="btn btn-ghost" onClick={load} disabled={loading}>
          Actualizar
        </button>
      </p>
      {isWompiConfigured() && wompiWebhookUrl && (
        <p className="admin-alert small" role="note">
          En <strong>localhost</strong> Wompi no redirige al volver del pago. Configura en el panel Wompi
          (modo pruebas) la URL de eventos:{' '}
          <code style={{ wordBreak: 'break-all' }}>{wompiWebhookUrl}</code>
          {' '}con evento <code>transaction.updated</code>. Si el webhook apunta a otro proyecto Supabase,
          los pedidos seguirán en pendiente.
        </p>
      )}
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
              <th>Acciones</th>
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
                      changeStatus(order, e.target.value as OrderStatus)
                    }
                  >
                    {statuses.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  {order.status === 'pendiente' && isWompiConfigured() && (
                    <button
                      type="button"
                      className="btn btn-ghost small"
                      style={{ display: 'block', marginTop: '0.35rem' }}
                      disabled={syncingOrderId === order.id}
                      onClick={() => verifyWompiPayment(order)}
                    >
                      {syncingOrderId === order.id ? 'Verificando…' : 'Verificar pago Wompi'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
