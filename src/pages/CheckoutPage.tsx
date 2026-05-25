import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useCart } from '@/context/CartContext'
import { useAuth } from '@/context/AuthContext'
import { formatPrice } from '@/lib/format'
import { createOrder } from '@/lib/orders'
import type { CheckoutForm } from '@/types/database'

const emptyForm: CheckoutForm = {
  customerName: '',
  customerEmail: '',
  customerPhone: '',
  shippingAddress: '',
  shippingCity: '',
  shippingNotes: '',
}

export function CheckoutPage() {
  const { items, subtotal, clearCart } = useCart()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState<CheckoutForm>(emptyForm)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (items.length === 0) {
    return (
      <div className="page page-center">
        <p>No hay productos en el carrito.</p>
        <Link to="/productos">Ver productos</Link>
      </div>
    )
  }

  function updateField<K extends keyof CheckoutForm>(key: K, value: CheckoutForm[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const orderId = await createOrder(items, form, user?.id ?? null)
      clearCart()
      navigate(
        `/pedido/${orderId}?email=${encodeURIComponent(form.customerEmail)}`
      )
    } catch {
      setError('No se pudo crear el pedido. Verifica Supabase y vuelve a intentar.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="page checkout">
      <h1>Checkout</h1>
      <div className="checkout-grid">
        <form className="form" onSubmit={handleSubmit}>
          <h2>Datos de envío</h2>
          <label>
            Nombre completo *
            <input
              required
              value={form.customerName}
              onChange={(e) => updateField('customerName', e.target.value)}
            />
          </label>
          <label>
            Correo *
            <input
              type="email"
              required
              value={form.customerEmail}
              onChange={(e) => updateField('customerEmail', e.target.value)}
            />
          </label>
          <label>
            Teléfono
            <input
              type="tel"
              value={form.customerPhone}
              onChange={(e) => updateField('customerPhone', e.target.value)}
            />
          </label>
          <label>
            Dirección *
            <input
              required
              value={form.shippingAddress}
              onChange={(e) => updateField('shippingAddress', e.target.value)}
            />
          </label>
          <label>
            Ciudad *
            <input
              required
              value={form.shippingCity}
              onChange={(e) => updateField('shippingCity', e.target.value)}
            />
          </label>
          <label>
            Notas de entrega
            <textarea
              rows={3}
              value={form.shippingNotes}
              onChange={(e) => updateField('shippingNotes', e.target.value)}
            />
          </label>

          {error && <p className="error-text">{error}</p>}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Procesando…' : 'Confirmar pedido'}
          </button>
          <p className="muted small">
            El pago en línea (Wompi / Mercado Pago) se integrará en el siguiente paso.
            Por ahora el pedido queda en estado pendiente.
          </p>
        </form>

        <aside className="checkout-summary">
          <h2>Resumen</h2>
          <ul>
            {items.map((i) => (
              <li key={i.productId}>
                {i.name} × {i.quantity} — {formatPrice(i.price * i.quantity)}
              </li>
            ))}
          </ul>
          <p className="checkout-total">
            <strong>Total:</strong> {formatPrice(subtotal)}
          </p>
        </aside>
      </div>
    </div>
  )
}
