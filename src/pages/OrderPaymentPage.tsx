import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { WompiCheckoutForm } from '@/components/WompiCheckoutForm'
import { formatPrice } from '@/lib/format'
import { isWompiConfigured } from '@/lib/payments'
import { fetchOrderById } from '@/lib/orders'
import { fetchWompiCheckout } from '@/lib/wompi'
import { formatEdgeFunctionError } from '@/lib/supabaseError'
import type { Order } from '@/types/database'

export function OrderPaymentPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const email = searchParams.get('email') ?? ''
  const [order, setOrder] = useState<Order | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [checkout, setCheckout] = useState<Awaited<ReturnType<typeof fetchWompiCheckout>> | null>(
    null
  )

  useEffect(() => {
    if (!id || !email) {
      setError('Falta el enlace de pago. Vuelve al checkout.')
      setLoading(false)
      return
    }

    if (!isWompiConfigured()) {
      setError('Wompi no está configurado. Añade VITE_WOMPI_PUBLIC_KEY en .env')
      setLoading(false)
      return
    }

    fetchOrderById(id, email)
      .then(async (o) => {
        if (!o) {
          setError('Pedido no encontrado.')
          return
        }
        setOrder(o)
        if (o.status === 'pagado') return
        const params = await fetchWompiCheckout(id, email)
        setCheckout(params)
      })
      .catch(async (err) => setError(await formatEdgeFunctionError(err)))
      .finally(() => setLoading(false))
  }, [id, email])

  if (loading) {
    return (
      <div className="page page-center">
        <p className="muted">Preparando pago…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="page">
        <p className="error-text">{error}</p>
        <Link to="/productos">Volver a la tienda</Link>
      </div>
    )
  }

  if (!order) return null

  if (order.status === 'pagado') {
    return (
      <div className="page">
        <h1>Pago recibido</h1>
        <p className="muted">Este pedido ya está pagado.</p>
        <Link to={`/pedido/${order.id}?email=${encodeURIComponent(email)}`} className="btn btn-primary">
          Ver pedido
        </Link>
      </div>
    )
  }

  return (
    <div className="page checkout">
      <h1>Pagar pedido</h1>
      <p className="muted">
        Referencia: <code>{id?.slice(0, 8)}…</code>
      </p>
      <p>
        <strong>Total a pagar:</strong> {formatPrice(order.total)}
      </p>

      {checkout ? (
        <WompiCheckoutForm checkout={checkout} totalCop={order.total} />
      ) : (
        <p className="error-text">No se pudo iniciar Wompi.</p>
      )}

      <p className="muted small" style={{ marginTop: '1.5rem' }}>
        Al pagar en Wompi el pedido pasará a <strong>pagado</strong> por webhook (unos segundos). En
        desarrollo local, Wompi no puede redirigir a localhost: después de pagar, abre el enlace de
        abajo.
      </p>
      <Link
        to={`/pedido/${order.id}?email=${encodeURIComponent(email)}&pago=wompi`}
        className="btn btn-ghost"
      >
        Ver pedido / volver a la tienda
      </Link>
    </div>
  )
}
