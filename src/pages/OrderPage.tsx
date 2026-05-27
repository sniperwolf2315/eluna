import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { OrderStatusBadge } from '@/components/OrderStatusBadge'
import { formatPrice } from '@/lib/format'
import { isWompiConfigured } from '@/lib/payments'
import { fetchOrderById } from '@/lib/orders'
import { syncWompiOrderPayment } from '@/lib/wompi'
import type { Order } from '@/types/database'

export function OrderPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const email = searchParams.get('email') ?? undefined
  const returnedFromWompi = searchParams.get('pago') === 'wompi'
  const wompiTransactionId = searchParams.get('id') ?? undefined
  const [order, setOrder] = useState<Order | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [syncMessage, setSyncMessage] = useState<string | null>(null)
  const [manualTxId, setManualTxId] = useState('')

  const loadOrder = useCallback(() => {
    if (!id) return Promise.resolve()
    return fetchOrderById(id, email)
      .then((data) => {
        if (!data) setError('Pedido no encontrado.')
        else {
          setError(null)
          setOrder(data)
        }
      })
      .catch(() => setError('No se pudo cargar el pedido.'))
  }, [id, email])

  useEffect(() => {
    if (!id) return
    setLoading(true)
    loadOrder().finally(() => setLoading(false))
  }, [id, loadOrder])

  useEffect(() => {
    if (!id || !email || !wompiTransactionId || !isWompiConfigured()) return
    if (order?.status === 'pagado') return

    let cancelled = false
    setSyncing(true)
    setSyncMessage(null)

    syncWompiOrderPayment(id, email, wompiTransactionId)
      .then(async (result) => {
        if (cancelled) return
        if (result.updated || result.alreadyPaid) {
          await loadOrder()
          setSyncMessage('Pago confirmado.')
        } else if (result.message) {
          setSyncMessage(result.message)
        } else if (result.status && result.status !== 'APPROVED') {
          setSyncMessage(`Estado en Wompi: ${result.status}`)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSyncMessage(
            'No se pudo verificar el pago automáticamente. Configura el webhook en Wompi o usa Actualizar en unos segundos.'
          )
        }
      })
      .finally(() => {
        if (!cancelled) setSyncing(false)
      })

    return () => {
      cancelled = true
    }
  }, [id, email, wompiTransactionId, order?.status, loadOrder])

  async function confirmPaymentManually(e: FormEvent) {
    e.preventDefault()
    if (!id || !email || !manualTxId.trim()) return

    setSyncing(true)
    setSyncMessage(null)
    try {
      const result = await syncWompiOrderPayment(id, email, manualTxId.trim())
      if (result.updated || result.alreadyPaid) {
        await loadOrder()
        setSyncMessage('Pago confirmado.')
        setManualTxId('')
      } else if (result.message) {
        setSyncMessage(result.message)
      } else if (result.status && result.status !== 'APPROVED') {
        setSyncMessage(`Estado en Wompi: ${result.status}`)
      } else if (result.error) {
        setSyncMessage(result.error)
      }
    } catch {
      setSyncMessage('No se pudo verificar el pago. Revisa el ID de transacción.')
    } finally {
      setSyncing(false)
    }
  }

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

      {syncing && (
        <p className="muted" role="status">Verificando pago con Wompi…</p>
      )}
      {syncMessage && !syncing && (
        <p className="muted" role="status">{syncMessage}</p>
      )}

      {order.status === 'pendiente' && isWompiConfigured() && email && (
        <div className="admin-alert" role="status">
          {returnedFromWompi ? (
            <p>
              {wompiTransactionId
                ? 'Confirmando tu pago con Wompi…'
                : 'Si pagaste en Wompi, el estado se actualiza por webhook o con el ID de transacción abajo.'}
            </p>
          ) : (
            <p>Este pedido está pendiente de pago.</p>
          )}
          <form onSubmit={confirmPaymentManually} style={{ marginTop: '0.75rem' }}>
            <label className="small muted" htmlFor="wompi-tx-id">
              ¿Ya pagaste? Pega el ID de transacción Wompi (comprobante o panel Wompi)
            </label>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.35rem' }}>
              <input
                id="wompi-tx-id"
                type="text"
                className="input"
                placeholder="ej. 12101649-1779764455-40232"
                value={manualTxId}
                onChange={(ev) => setManualTxId(ev.target.value)}
                disabled={syncing}
                style={{ flex: '1 1 12rem', minWidth: 0 }}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={syncing || !manualTxId.trim()}
              >
                Confirmar pago
              </button>
            </div>
          </form>
          <Link
            to={`/pedido/${order.id}/pagar?email=${encodeURIComponent(email)}`}
            className="btn btn-ghost"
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

      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <Link to="/" className="btn btn-ghost">
          Volver a la tienda
        </Link>
        <Link to="/productos" className="btn btn-primary">
          Seguir comprando
        </Link>
      </div>
    </div>
  )
}
