import { useEffect, useMemo, useState, type FormEvent } from 'react'

import { Link, useNavigate } from 'react-router-dom'

import { useCart } from '@/context/CartContext'

import { useAuth } from '@/context/AuthContext'

import { ShippingLocationSelect } from '@/components/ShippingLocationSelect'

import { formatPrice, normalizeCop, roundCopUp } from '@/lib/format'

import { validateCartAgainstCatalog } from '@/lib/cartValidation'
import { isWompiConfigured } from '@/lib/payments'
import { createOrder } from '@/lib/orders'
import { triggerOrderEmail } from '@/lib/orderEmails'

import { quoteShipping, type ShippingEstimate } from '@/lib/shipping'

import { formatSupabaseError } from '@/lib/supabaseError'

import {

  DEFAULT_DEPARTMENT,

  getMunicipalities,

} from '@/data/locations-colombia'

import type { CheckoutForm, ShippingCartLine } from '@/types/database'



const defaultMunicipality = getMunicipalities(DEFAULT_DEPARTMENT)[0] ?? ''



const emptyForm: CheckoutForm = {

  customerName: '',

  customerEmail: '',

  customerPhone: '',

  shippingAddress: '',

  shippingDepartment: DEFAULT_DEPARTMENT,

  shippingMunicipality: defaultMunicipality,

  shippingNotes: '',

}



const defaultShipping: ShippingEstimate = {

  cost: 0,

  carrier: 'inter_rapidisimo',

  label: 'Ingresa municipio para calcular envío',

  etaDays: '',

  source: 'local',

}



export function CheckoutPage() {

  const { items, subtotal, clearCart, replaceItems } = useCart()

  const { user } = useAuth()

  const navigate = useNavigate()

  const [form, setForm] = useState<CheckoutForm>(emptyForm)

  const [shipping, setShipping] = useState<ShippingEstimate>(defaultShipping)

  const [shippingLoading, setShippingLoading] = useState(false)

  const [submitting, setSubmitting] = useState(false)

  const [error, setError] = useState<string | null>(null)



  const shippingLines: ShippingCartLine[] = useMemo(

    () =>

      items.map((i) => ({

        dispatchMode: i.dispatchMode,

        quantity: i.quantity,

        price: i.price,

      })),

    [items]

  )



  const needsShippingQuote = useMemo(

    () => items.some((i) => i.dispatchMode === 'store'),

    [items]

  )



  const destinationCity = form.shippingMunicipality.trim()



  useEffect(() => {

    if (!needsShippingQuote) {

      quoteShipping('', shippingLines).then(setShipping)

      return

    }



    if (!destinationCity) {

      setShipping(defaultShipping)

      return

    }



    let cancelled = false

    setShippingLoading(true)

    quoteShipping(destinationCity, shippingLines, form.shippingDepartment)

      .then((est) => {

        if (!cancelled) setShipping(est)

      })

      .finally(() => {

        if (!cancelled) setShippingLoading(false)

      })



    return () => {

      cancelled = true

    }

  }, [destinationCity, form.shippingDepartment, shippingLines, needsShippingQuote])



  const total = normalizeCop(subtotal + roundCopUp(shipping.cost))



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

    if (!form.shippingDepartment || !form.shippingMunicipality) {

      setError('Selecciona departamento y municipio de envío.')

      return

    }

    const email = form.customerEmail.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setError('Usa un correo válido (ej. nombre@gmail.com). Correos como mig@mig pueden fallar en Wompi.')
      return
    }

    setSubmitting(true)

    setError(null)

    try {
      const { valid, removedNames } = await validateCartAgainstCatalog(items)

      if (removedNames.length > 0) {
        replaceItems(valid)
        if (valid.length === 0) {
          setError(
            'Los productos del carrito ya no existen en la tienda (suele pasar tras reorganizar la base de datos). Vacía el carrito y vuelve a agregar productos.'
          )
          return
        }
        setError(
          `Se quitaron productos que ya no existen: ${removedNames.join(', ')}. Revisa el resumen y confirma de nuevo.`
        )
        return
      }

      const finalShipping = await quoteShipping(
        destinationCity,
        shippingLines,
        form.shippingDepartment
      )

      const orderId = await createOrder(valid, form, user?.id ?? null, finalShipping)
      try {
        await triggerOrderEmail('order_created', orderId, form.customerEmail)
      } catch (mailErr) {
        console.warn('No se pudo enviar correo de confirmacion:', mailErr)
      }

      clearCart()

      const emailParam = encodeURIComponent(form.customerEmail)
      if (isWompiConfigured()) {
        navigate(`/pedido/${orderId}/pagar?email=${emailParam}`)
      } else {
        navigate(`/pedido/${orderId}?email=${emailParam}`)
      }

    } catch (err) {

      setError(

        `No se pudo crear el pedido. ${formatSupabaseError(err)} Si persiste, ejecuta supabase/schema.sql (ver supabase/README.md).`

      )

    } finally {

      setSubmitting(false)

    }

  }



  return (

    <div className="page checkout">

      <h1>Checkout</h1>

      <div className="checkout-grid">

        <form className="form checkout-form" onSubmit={handleSubmit} noValidate>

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

          <ShippingLocationSelect

            department={form.shippingDepartment}

            municipality={form.shippingMunicipality}

            onDepartmentChange={(shippingDepartment) =>

              updateField('shippingDepartment', shippingDepartment)

            }

            onMunicipalityChange={(shippingMunicipality) =>

              updateField('shippingMunicipality', shippingMunicipality)

            }

          />

          <label>

            Dirección *

            <input

              required

              value={form.shippingAddress}

              onChange={(e) => updateField('shippingAddress', e.target.value)}

              placeholder="Calle, número, barrio, complemento"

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



          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>

            {submitting
              ? 'Procesando…'
              : isWompiConfigured()
                ? `Continuar al pago — ${formatPrice(total)}`
                : `Confirmar pedido — ${formatPrice(total)}`}

          </button>

        </form>



        <aside className="checkout-summary">

          <h2>Resumen</h2>

          <ul className="checkout-lines">

            {items.map((i) => (

              <li key={i.lineId}>

                <span>

                  {i.name}

                  {i.sizeLabel ? ` · Talla ${i.sizeLabel}` : ''}
                  {i.colorLabel ? ` · ${i.colorLabel}` : ''}

                  {i.dispatchMode === 'supplier' ? ' · Envío proveedor' : ''} × {i.quantity}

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

              <span>

                {shippingLoading ? 'Calculando envío…' : shipping.label}

              </span>

              <span>

                {shippingLoading

                  ? '…'

                  : shipping.cost === 0 && (!needsShippingQuote || destinationCity)

                    ? 'Gratis'

                    : needsShippingQuote && !destinationCity

                      ? '—'

                      : formatPrice(shipping.cost)}

              </span>

            </p>

            <p className="checkout-total">

              <strong>Total</strong>

              <strong>{formatPrice(total)}</strong>

            </p>

          </div>

          {form.shippingDepartment && form.shippingMunicipality && (

            <p className="muted small">

              Envío a: {form.shippingMunicipality}, {form.shippingDepartment}

            </p>

          )}

          {shipping.etaDays && (

            <p className="muted small">{shipping.etaDays}</p>

          )}

        </aside>

      </div>

    </div>

  )

}


