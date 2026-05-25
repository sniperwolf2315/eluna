import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { OrderStatusBadge } from '@/components/OrderStatusBadge'
import { formatPrice } from '@/lib/format'
import { isWompiConfigured } from '@/lib/payments'
import { fetchOrderById } from '@/lib/orders'
import type { Order } from '@/types/database'

export function OrderPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const email = searchParams.get('email') ?? undefined
  const returnedFromWompi = searchParams.get('pago') === 'wompi'
  const [order, setOrder] = useState<Order | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    fetchOrderById(id, email)
      .then((data) => {
        if (!data) setError('Pedido no encontrado.')
        else setOrder(data)
      })
      .catch(() => setError('No se pudo cargar el pedido.'))
      .finally(() => setLoading(false))
  }, [id, email])

  if (loading) return <div className="page"><p className="muted">Cargando…</p></div>
  if (error || !order) {
    return (
      <div className="page">
        <p className="error-text">{error ?? 'Pedido no encontrado'}</p>
        <Link to="/">Ir al inicio</Link>
      </div>
    )
  }

  return (
    <div className="page">
      <h1>{order.status === 'pagado' ? 'Pedido pagado' : 'Pedido registrado'}</h1>
      <p className="muted">Referencia: <code>{order.id.slice(0, 8)}…</code></p>
      <OrderStatusBadge status={order.status} />

      {order.status === 'pendiente' && isWompiConfigured() && email && (
        <div className="admin-alert" role="status">
          {returnedFromWompi ? (
            <p>
              Si acabas de pagar en Wompi, el estado puede actualizarse en unos segundos. Recarga
              esta página.
            </p>
          ) : (
            <p>Este pedido está pendiente de pago.</p>
          )}
          <Link
            to={`/pedido/${order.id}/pagar?email=${encodeURIComponent(email)}`}
            className="btn btn-primary"
            style={{ marginTop: '0.75rem' }}
          >
            Pagar con Wompi
          </Link>
        </div>
      )}

      <section className="section">
        <h2>Detalle</h2>
        <ul>
          {(order.order_items ?? []).map((item) => (
            <li key={item.id}>
              {item.product_name} × {item.quantity} — {formatPrice(item.line_total)}
            </li>
          ))}
        </ul>
        <p><strong>Subtotal:</strong> {formatPrice(order.subtotal)}</p>
        {(order.shipping_cost ?? 0) > 0 && (
          <p><strong>Envío:</strong> {formatPrice(order.shipping_cost!)}</p>
        )}
        <p><strong>Total:</strong> {formatPrice(order.total)}</p>
      </section>

      <section className="section">
        <h2>Envío</h2>
        <p>{order.customer_name}</p>
        <p>
          {order.shipping_address}
          <br />
          {order.shipping_municipality ?? order.shipping_city}
          {order.shipping_department ? `, ${order.shipping_department}` : ''}
        </p>
        <p>{order.customer_email}</p>
      </section>

      <Link to="/productos" className="btn btn-primary">
        Seguir comprando
      </Link>
    </div>
  )
}
