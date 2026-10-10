import { escapeHtml, formatCop } from './resendMail.ts'

export type InvoiceLine = {
  name: string
  quantity: number
  unitPrice: number
  lineTotal: number
}

export type InvoicePaymentMethod = 'efectivo' | 'transferencia' | 'nequi' | 'tarjeta' | null

export type ElunaInvoice = {
  folio: string
  dateLabel: string
  customerName: string
  customerPhone: string
  address: string
  saleKind: 'detal' | 'mayorista'
  items: InvoiceLine[]
  notes: string
  subtotal: number
  discount: number
  shipping: number
  total: number
  payment: InvoicePaymentMethod
  amountPaid: number
  remaining: number
  extraHtml?: string
}

const PURPLE = '#6d4e9a'
const LILAC = '#efe4f8'
const LILAC_DEEP = '#e3d2f4'
const INK = '#4a3568'
const LINE = '#d9c6ee'

function money(value: number): string {
  return formatCop(value).replace('COP', '').trim()
}

function box(checked: boolean): string {
  return `<span style="display:inline-block; width:14px; height:14px; border:1.5px solid ${PURPLE}; border-radius:3px; text-align:center; line-height:14px; font-size:11px; color:${PURPLE}; vertical-align:middle;">${checked ? '✓' : '&nbsp;'}</span>`
}

export function invoiceFolio(id: string): string {
  const compact = id.replace(/-/g, '').slice(0, 4).toUpperCase()
  return `EL-${compact}`
}

const ASSET_BASE = 'https://eluna-7y4.pages.dev/images/invoice'

function art(file: string, alt: string, width: number): string {
  return `<img src="${ASSET_BASE}/${file}" alt="${escapeHtml(alt)}" width="${width}" style="display:block; max-width:100%; height:auto; border:0;" />`
}

export function renderElunaInvoice(invoice: ElunaInvoice): { html: string; text: string } {
  const rowCount = Math.max(invoice.items.length, 10)
  const rows = Array.from({ length: rowCount }, (_, index) => {
    const item = invoice.items[index]
    const bg = index % 2 === 0 ? '#ffffff' : '#faf6fd'
    return `<tr style="background:${bg};">
      <td style="padding:7px 6px; border-bottom:1px solid ${LINE}; text-align:center; color:${INK};">${index + 1}</td>
      <td style="padding:7px 8px; border-bottom:1px solid ${LINE}; color:${INK};">${item ? escapeHtml(item.name) : '&nbsp;'}</td>
      <td style="padding:7px 6px; border-bottom:1px solid ${LINE}; text-align:center; color:${INK};">${item ? item.quantity : ''}</td>
      <td style="padding:7px 6px; border-bottom:1px solid ${LINE}; text-align:right; color:${INK};">${item ? money(item.unitPrice) : ''}</td>
      <td style="padding:7px 8px; border-bottom:1px solid ${LINE}; text-align:right; color:${INK};">${item ? money(item.lineTotal) : ''}</td>
    </tr>`
  }).join('')

  const payFile: Record<Exclude<InvoicePaymentMethod, null>, string> = {
    efectivo: 'pay-efectivo.png',
    transferencia: 'pay-transferencia.png',
    nequi: 'pay-nequi.png',
    tarjeta: 'pay-tarjeta.png',
  }
  const payAlt: Record<Exclude<InvoicePaymentMethod, null>, string> = {
    efectivo: 'Efectivo',
    transferencia: 'Transferencia',
    nequi: 'Nequi / Daviplata',
    tarjeta: 'Tarjeta',
  }
  const pay = (method: Exclude<InvoicePaymentMethod, null>) =>
    `<td style="width:25%; text-align:center; padding:6px 4px; vertical-align:top; ${invoice.payment === method ? `background:${LILAC}; border-radius:10px;` : ''}">
      ${art(payFile[method], payAlt[method], 110)}
    </td>`

  const html = `
  <div style="font-family:Georgia, 'Segoe UI', Arial, sans-serif; max-width:720px; margin:0 auto; background:#fffafd; color:${INK}; border:1px solid ${LILAC_DEEP}; border-radius:18px; overflow:hidden;">
    <div style="padding:8px 8px 0; background:#fffafd;">
      ${art('header.png', 'ELUNA Vive bonito', 640)}
    </div>

    <div style="padding:8px 16px 16px;">
      <table width="100%" style="border-collapse:collapse; margin:8px 0 12px;">
        <tr>
          <td style="background:${LILAC}; border-radius:14px; padding:10px 14px; font-size:18px; letter-spacing:0.04em; color:${PURPLE}; font-weight:700;">FACTURA DE VENTA</td>
          <td style="width:16px;"></td>
          <td style="width:190px; background:#fff; border:2px solid ${LILAC_DEEP}; border-radius:14px; padding:8px 12px;">
            <span style="font-size:12px; color:${PURPLE};">N.°</span>
            <strong style="float:right; font-size:18px; color:${PURPLE};">${escapeHtml(invoice.folio)}</strong>
          </td>
        </tr>
      </table>

      <table width="100%" style="border-collapse:collapse; background:#fff; border:1px solid ${LINE}; border-radius:12px;">
        <tr>
          <td style="width:58%; padding:10px 12px; vertical-align:top; border-right:1px solid ${LINE};">
            <p style="margin:0 0 6px; font-size:13px;"><strong>Nombre completo:</strong> ${escapeHtml(invoice.customerName || '—')}</p>
            <p style="margin:0 0 6px; font-size:13px;"><strong>Teléfono:</strong> ${escapeHtml(invoice.customerPhone || '—')}</p>
            <p style="margin:0; font-size:13px;"><strong>Dirección:</strong> ${escapeHtml(invoice.address || '—')}</p>
          </td>
          <td style="padding:10px 12px; vertical-align:top;">
            <p style="margin:0 0 8px; font-size:13px;"><strong>Fecha:</strong> ${escapeHtml(invoice.dateLabel)}</p>
            <p style="margin:0; font-size:13px;"><strong>Tipo de venta:</strong><br/>
              ${box(invoice.saleKind === 'detal')} Detal &nbsp;&nbsp; ${box(invoice.saleKind === 'mayorista')} Mayorista
            </p>
          </td>
        </tr>
      </table>

      <table width="100%" style="border-collapse:collapse; margin-top:12px; border:1px solid ${LINE}; border-radius:12px; overflow:hidden;">
        <thead>
          <tr style="background:${LILAC_DEEP}; color:${PURPLE};">
            <th style="padding:8px 6px; font-size:12px; width:42px;">N.°</th>
            <th style="padding:8px 8px; font-size:12px; text-align:left;">Producto / Descripción</th>
            <th style="padding:8px 6px; font-size:12px;">Cantidad</th>
            <th style="padding:8px 6px; font-size:12px; text-align:right;">Valor Unitario</th>
            <th style="padding:8px 8px; font-size:12px; text-align:right;">Valor Total</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>

      <table width="100%" style="border-collapse:collapse; margin-top:12px;">
        <tr>
          <td style="width:58%; vertical-align:top; padding-right:12px;">
            <div style="border:1px solid ${LINE}; border-radius:12px; padding:10px 12px; min-height:92px; background:#fff;">
              <strong style="font-size:13px;">Observaciones:</strong>
              <p style="margin:8px 0 0; font-size:13px; line-height:1.45;">${invoice.notes ? escapeHtml(invoice.notes) : '&nbsp;'}</p>
            </div>
          </td>
          <td style="vertical-align:top;">
            <table width="100%" style="border-collapse:collapse; border:1px solid ${LINE}; border-radius:12px; overflow:hidden; background:#fff;">
              <tr><td style="padding:7px 10px; border-bottom:1px solid ${LINE};">Subtotal</td><td style="padding:7px 10px; border-bottom:1px solid ${LINE}; text-align:right;">${money(invoice.subtotal)}</td></tr>
              <tr><td style="padding:7px 10px; border-bottom:1px solid ${LINE};">Descuento</td><td style="padding:7px 10px; border-bottom:1px solid ${LINE}; text-align:right;">${money(invoice.discount)}</td></tr>
              <tr><td style="padding:7px 10px; border-bottom:1px solid ${LINE};">Envío</td><td style="padding:7px 10px; border-bottom:1px solid ${LINE}; text-align:right;">${money(invoice.shipping)}</td></tr>
              <tr style="background:${LILAC};"><td style="padding:8px 10px; font-weight:700; color:${PURPLE};">TOTAL A PAGAR</td><td style="padding:8px 10px; text-align:right; font-weight:700; color:${PURPLE};">${money(invoice.total)}</td></tr>
            </table>
          </td>
        </tr>
      </table>

      <p style="margin:14px 0 6px; font-size:13px;"><strong>Medio de pago:</strong></p>
      <table width="100%" style="border-collapse:collapse; border:1px solid ${LINE}; border-radius:12px; background:#fff;">
        <tr>
          ${pay('efectivo')}
          ${pay('transferencia')}
          ${pay('nequi')}
          ${pay('tarjeta')}
        </tr>
      </table>

      <p style="margin:12px 0 4px; font-size:13px;"><strong>Abono:</strong> ${money(invoice.amountPaid)}</p>
      <p style="margin:0 0 12px; font-size:13px;"><strong>Saldo pendiente:</strong> ${money(invoice.remaining)}</p>
      ${invoice.extraHtml ?? ''}

      <table width="100%" style="border-collapse:collapse; margin-top:8px;">
        <tr>
          <td style="vertical-align:bottom; width:52%;">${art('thanks.png', 'Gracias por elegir Eluna', 280)}</td>
          <td style="vertical-align:bottom; text-align:right;">${art('descansa.png', 'Descansa, siempre es un buen plan', 240)}</td>
        </tr>
      </table>
      <p style="margin:6px 0 8px; font-size:11px; color:#8a78a4;">Modelo ilustrativo. No es una factura electrónica validada por la DIAN.</p>
    </div>
  </div>`

  const lines = invoice.items
    .map((item, i) => `${i + 1}. ${item.name} x${item.quantity} ${money(item.lineTotal)}`)
    .join('\n')
  const text = `ELUNA — Factura de venta ${invoice.folio}
Fecha: ${invoice.dateLabel}
Cliente: ${invoice.customerName}
Teléfono: ${invoice.customerPhone || '—'}
Dirección: ${invoice.address || '—'}
Tipo: ${invoice.saleKind === 'mayorista' ? 'Mayorista' : 'Detal'}

${lines || 'Sin productos'}

Subtotal: ${money(invoice.subtotal)}
Descuento: ${money(invoice.discount)}
Envío: ${money(invoice.shipping)}
TOTAL: ${money(invoice.total)}
Abono: ${money(invoice.amountPaid)}
Saldo pendiente: ${money(invoice.remaining)}
${invoice.notes ? `Observaciones: ${invoice.notes}\n` : ''}
Gracias por elegir Eluna. No es factura electrónica DIAN.
`

  return { html, text }
}
