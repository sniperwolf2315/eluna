/** Configuración de pasarela Wompi (Colombia) */

export const WOMPI_CHECKOUT_URL = 'https://checkout.wompi.co/p/'

export function isWompiConfigured(): boolean {
  const key = import.meta.env.VITE_WOMPI_PUBLIC_KEY
  return Boolean(key && !String(key).includes('pub_xxx'))
}

export function buildWompiReference(orderId: string): string {
  return `eluna-${orderId}`
}

/** COP entero → centavos Wompi (ej. 99400 → 9940000) */
export function copToWompiCents(amountCop: number): number {
  return Math.round(amountCop * 100)
}

/** Wompi/CloudFront devuelve 403 si redirect-url apunta a localhost o redes locales. */
export function isBlockedWompiRedirectBase(base: string): boolean {
  try {
    const host = new URL(base).hostname.toLowerCase()
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.local') ||
      host.startsWith('192.168.') ||
      host.startsWith('10.')
    )
  } catch {
    return true
  }
}
