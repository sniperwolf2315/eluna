export function openInvoiceWhatsapp(input: {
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
  ]
    .filter(Boolean)
    .join('\n')
  window.open(`https://wa.me/${intl}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer')
}
