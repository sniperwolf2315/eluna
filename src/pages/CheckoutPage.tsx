import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useCart } from '@/context/CartContext'
import { useAuth } from '@/context/AuthContext'
import { formatPrice } from '@/lib/format'
import { createOrder } from '@/lib/orders'
import { estimateShipping } from '@/lib/shipping'
import type { CheckoutForm } from '@/types/database'

const emptyForm: CheckoutForm = {
  customerName: '',
  customerEmail: '',
  customerPhone: '',
  shippingAddress: '',
  shippingCity: '',
  shippingNotes: '',
}

const CITY_SUGGESTIONS = [
  'Bogotá',
  'Medellín',
  'Cali',
  'Barranquilla',
  'Bucaramanga',
  'Cartagena',
  'Pereira',
  'Manizales',
  'Cúcuta',
  'Ibagué',
]

export function CheckoutPage() {
  const { items, subtotal, itemCount, clearCart } = useCart()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState<CheckoutForm>(emptyForm)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const shipping = useMemo(
    () => estimateShipping(form.shippingCity, subtotal, itemCount),
    [form.shippingCity, subtotal, itemCount]
  )

  const total = subtotal + shipping.cost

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
      const orderId = await createOrder(items, form, user?.id ?? null, shipping)
      clearCart()
      navigate(
        `/pedido/${orderId}?email=${encodeURIComponent(form.customerEmail)}`
      )
    } catch {
      setError(
        'No se pudo crear el pedido. Si es la primera vez, ejecuta supabase/add-shipping.sql en Supabase.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="page checkout">
      <h1>Checkout</h1>
      <div className="checkout-grid">
        <form className="form checkout-form" onSubmit={handleSubmit}>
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
              list="ciudades-col"
              value={form.shippingCity}
              onChange={(e) => updateField('shippingCity', e.target.value)}
              placeholder="Ej. Bogotá"
            />
            <datalist id="ciudades-col">
              {CITY_SUGGESTIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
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

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'Procesando…' : `Confirmar pedido — ${formatPrice(total)}`}
          </button>
          <p className="muted small">
            Envío estimado vía Inter Rapidísimo. Pago en línea (Wompi) en el siguiente paso.
          </p>
        </form>

        <aside className="checkout-summary">
          <h2>Resumen</h2>
          <ul className="checkout-lines">
            {items.map((i) => (
              <li key={i.productId}>
                <span>
                  {i.name} × {i.quantity}
                </span>
                <span>{formatPrice(i.price * i.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className="checkout-lines checkout-totals">
            <p>
              <span>Subtotal</span>
              <span>{formatPrice(subtotal)}</span>
            </p>
            <p>
              <span>{shipping.label}</span>
              <span>{shipping.cost === 0 ? 'Gratis' : formatPrice(shipping.cost)}</span>
            </p>
            <p className="checkout-total">
              <strong>Total</strong>
              <strong>{formatPrice(total)}</strong>
            </p>
          </div>
          <p className="muted small">{shipping.etaDays}</p>
        </aside>
      </div>
    </div>
  )
}
