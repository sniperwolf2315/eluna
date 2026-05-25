import { formatPrice } from '@/lib/format'
import { WOMPI_CHECKOUT_URL } from '@/lib/payments'
import type { WompiCheckoutParams } from '@/lib/wompi'

interface WompiCheckoutFormProps {
  checkout: WompiCheckoutParams
  totalCop: number
}

export function WompiCheckoutForm({ checkout, totalCop }: WompiCheckoutFormProps) {
  return (
    <form className="wompi-checkout-form" action={WOMPI_CHECKOUT_URL} method="GET">
      <input type="hidden" name="public-key" value={checkout.publicKey} />
      <input type="hidden" name="currency" value={checkout.currency} />
      <input type="hidden" name="amount-in-cents" value={String(checkout.amountInCents)} />
      <input type="hidden" name="reference" value={checkout.reference} />
      <input type="hidden" name="signature:integrity" value={checkout.integritySignature} />
      {checkout.redirectUrl && (
        <input type="hidden" name="redirect-url" value={checkout.redirectUrl} />
      )}
      <input
        type="hidden"
        name="customer-data:email"
        value={checkout.customerEmail}
      />
      {checkout.customerName && (
        <input
          type="hidden"
          name="customer-data:full-name"
          value={checkout.customerName}
        />
      )}
      {checkout.customerPhone && (
        <input
          type="hidden"
          name="customer-data:phone-number"
          value={checkout.customerPhone}
        />
      )}
      <p className="muted small">
        Pagarás en la pasarela segura de Wompi (tarjeta, PSE, Nequi y más).
      </p>
      <button type="submit" className="btn btn-primary btn-block">
        Pagar {formatPrice(totalCop)} con Wompi
      </button>
    </form>
  )
}
