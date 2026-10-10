import { STORE_WHATSAPP_LABEL } from '@/lib/storeWhatsapp'

export function invoiceWhatsappUrl(input: {
  phone: string
  customerName: string
  lines: string[]
  total: number
  notes?: string
}) {
  const digits = input.phone.replace(/\D/g, '')
  const intl = digits.startsWith('57') ? digits : `57${digits}`
  const total = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(input.total)
  const text = [
    'ELUNA — Factura de venta',
    `Hola ${input.customerName || ''}, gracias por elegir Eluna.`,
    '',
    ...input.lines,
    '',
    `Total: ${total}`,
    input.notes ? `Observaciones: ${input.notes}` : '',
    '',
    'Descansa, siempre es un buen plan.',
    'Instagram @holaeluna',
    `Enviado desde el WhatsApp de Eluna ${STORE_WHATSAPP_LABEL}`,
  ]
    .filter(Boolean)
    .join('\n')
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`
}

export function openInvoiceWhatsapp(
  input: Parameters<typeof invoiceWhatsappUrl>[0],
  popup?: Window | null
) {
  const url = invoiceWhatsappUrl(input)
  if (popup) {
    popup.location.href = url
    return popup
  }
  return window.open(url, '_blank', 'noopener,noreferrer')
}
