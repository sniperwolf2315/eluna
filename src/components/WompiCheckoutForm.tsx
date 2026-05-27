import type { WompiCheckoutParams } from '@/lib/wompi'
import { formatPrice } from '@/lib/format'
import { isBlockedWompiRedirectBase, WOMPI_CHECKOUT_URL } from '@/lib/payments'

interface WompiCheckoutFormProps {
  checkout: WompiCheckoutParams
  totalCop: number
}

export function WompiCheckoutForm({ checkout, totalCop }: WompiCheckoutFormProps) {
  const rawRedirect = checkout.redirectUrl?.trim() || ''
  const redirectUrl =
    rawRedirect && !isBlockedWompiRedirectBase(rawRedirect) ? rawRedirect : undefined

  const signature = checkout.integritySignature?.trim() ?? ''
  const publicKey = checkout.publicKey?.trim() ?? ''

  if (!publicKey.startsWith('pub_test_') && !publicKey.startsWith('pub_prod_')) {
    return (
      <p className="error-text">
        La pasarela no recibió una llave pública válida desde Supabase. En el proyecto{' '}
        <strong>DEV</strong> (o el que uses), Edge Functions → Secrets →{' '}
        <code>WOMPI_PUBLIC_KEY</code> debe ser exactamente tu <code>pub_test_…</code> del panel
        Wompi (la misma que <code>VITE_WOMPI_PUBLIC_KEY</code> en <code>.env</code>). Sin comillas.
        Luego recarga esta página.
      </p>
    )
  }

  if (signature.length < 32) {
    return (
      <p className="error-text">
        Falta la firma de integridad. En Supabase → Edge Functions → Secrets confirma que
        WOMPI_INTEGRITY_SECRET sea el valor <code>test_integrity_…</code> del panel Wompi (modo
        pruebas), luego vuelve a desplegar wompi-checkout.
      </p>
    )
  }

  return (
    <form className="wompi-checkout-form" action={WOMPI_CHECKOUT_URL} method="GET">
      <input type="hidden" name="public-key" value={publicKey} />
      <input type="hidden" name="currency" value={checkout.currency} />
      <input type="hidden" name="amount-in-cents" value={String(checkout.amountInCents)} />
      <input type="hidden" name="reference" value={checkout.reference} />
      <input type="hidden" name="signature:integrity" value={signature} />
      {redirectUrl && <input type="hidden" name="redirect-url" value={redirectUrl} />}
      {/* Solo email: nombre/teléfono opcionales pueden romper validación Wompi */}
      <input type="hidden" name="customer-data:email" value={checkout.customerEmail} />

      <p className="muted small">
        Pagarás en la pasarela segura de Wompi (tarjeta, PSE, Nequi y más).
        {redirectUrl
          ? ' Al terminar volverás automáticamente a Eluna para ver tu pedido.'
          : ' En local Wompi no redirige a localhost: al terminar el pago, vuelve a la pestaña de Eluna o usa «Ver pedido».'}
      </p>
      <button type="submit" className="btn btn-primary btn-block">
        Pagar {formatPrice(totalCop)} con Wompi
      </button>
    </form>
  )
}
