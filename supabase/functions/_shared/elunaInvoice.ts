import { escapeHtml } from './resendMail.ts'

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

const INK = '#5a3d82'
const FONT = "'Segoe UI', Georgia, sans-serif"
const ASSET_BASE = 'https://eluna-7y4.pages.dev/images/invoice'
const TEMPLATE = `${ASSET_BASE}/plantilla.jpg`

export function invoiceFolio(id: string): string {
  const compact = id.replace(/-/g, '').slice(0, 4).toUpperCase()
  return `EL-${compact}`
}

function money(value: number): string {
  return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(value)
}

function clip(value: string, max: number): string {
  const clean = value.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  return `${clean.slice(0, max - 1)}…`
}

function mark(on: boolean): string {
  return on ? '✓' : ''
}

export function renderElunaInvoice(invoice: ElunaInvoice): { html: string; text: string } {
  const items = invoice.items.slice(0, 10)
  const productRows = Array.from({ length: 10 }, (_, index) => {
    const item = items[index]
    const name = item ? escapeHtml(clip(item.name, 34)) : ''
    const qty = item ? String(item.quantity) : ''
    const unit = item ? money(item.unitPrice) : ''
    const total = item ? money(item.lineTotal) : ''
    return `<tr>
      <td width="52" height="28" style="height:28px;line-height:28px;font-size:1px;">&nbsp;</td>
      <td width="286" style="height:28px;line-height:28px;font-size:12px;color:${INK};font-family:${FONT};padding:0 6px;white-space:nowrap;">${name}</td>
      <td width="90" align="center" style="height:28px;line-height:28px;font-size:12px;color:${INK};font-family:${FONT};">${qty}</td>
      <td width="122" align="right" style="height:28px;line-height:28px;font-size:12px;color:${INK};font-family:${FONT};padding-right:8px;">${unit}</td>
      <td width="123" align="right" style="height:28px;line-height:28px;font-size:12px;color:${INK};font-family:${FONT};padding-right:22px;">${total}</td>
    </tr>`
  }).join('')

  const pay = (method: Exclude<InvoicePaymentMethod, null>) =>
    invoice.payment === method ? '<span style="display:inline-block;margin-top:-12px;">✓</span>' : ''

  const notes = invoice.notes ? escapeHtml(clip(invoice.notes, 160)) : ''
  const amountCell = `height:28px;line-height:28px;font-size:13px;color:${INK};font-family:${FONT};font-weight:600;padding:0 28px 0 0;text-align:right;`

  const html = `
  <div style="margin:0 auto;max-width:673px;">
    <table role="presentation" width="673" cellpadding="0" cellspacing="0" border="0" background="${TEMPLATE}" style="border-collapse:collapse;width:673px;height:1024px;background-image:url('${TEMPLATE}');background-repeat:no-repeat;background-size:673px 1024px;background-position:top left;">
      <tr>
        <td valign="top" height="1024" style="padding:0;height:1024px;">
          <table role="presentation" width="673" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:673px;">
            <tr><td colspan="2" height="206" style="height:206px;line-height:206px;font-size:1px;">&nbsp;</td></tr>
            <tr>
              <td width="400" height="28" style="height:28px;line-height:28px;font-size:1px;">&nbsp;</td>
              <td width="273" align="left" style="height:28px;line-height:28px;font-size:15px;font-weight:700;color:${INK};font-family:${FONT};padding:0 0 0 148px;">${escapeHtml(invoice.folio)}</td>
            </tr>
            <tr><td colspan="2" height="22" style="height:22px;line-height:22px;font-size:1px;">&nbsp;</td></tr>
            <tr>
              <td width="400" height="26" style="height:26px;line-height:26px;font-size:13px;color:${INK};font-family:${FONT};padding:0 8px 0 168px;white-space:nowrap;">${escapeHtml(clip(invoice.customerName || '', 28))}</td>
              <td width="273" style="height:26px;line-height:26px;font-size:13px;color:${INK};font-family:${FONT};padding:0 12px 0 112px;white-space:nowrap;">${escapeHtml(invoice.dateLabel)}</td>
            </tr>
            <tr>
              <td height="30" style="height:30px;line-height:30px;font-size:13px;color:${INK};font-family:${FONT};padding:0 8px 0 118px;white-space:nowrap;">${escapeHtml(clip(invoice.customerPhone || '', 22))}</td>
              <td style="font-size:1px;line-height:30px;">&nbsp;</td>
            </tr>
            <tr>
              <td height="32" style="height:32px;line-height:32px;font-size:13px;color:${INK};font-family:${FONT};padding:0 8px 0 122px;white-space:nowrap;">${escapeHtml(clip(invoice.address || '', 26))}</td>
              <td style="height:32px;line-height:32px;font-size:16px;font-weight:700;color:${INK};font-family:${FONT};padding:0 0 0 70px;">${mark(invoice.saleKind === 'detal')}<span style="display:inline-block;width:86px;">&nbsp;</span>${mark(invoice.saleKind === 'mayorista')}</td>
            </tr>
            <tr><td colspan="2" height="70" style="height:70px;line-height:70px;font-size:1px;">&nbsp;</td></tr>
          </table>
          <table role="presentation" width="673" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:673px;">
            ${productRows}
          </table>
          <table role="presentation" width="673" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:673px;">
            <tr><td colspan="2" height="14" style="height:14px;line-height:14px;font-size:1px;">&nbsp;</td></tr>
            <tr>
              <td width="378" height="132" valign="top" style="height:132px;padding:18px 18px 0 24px;font-size:12px;line-height:16px;color:${INK};font-family:${FONT};">${notes}</td>
              <td width="295" valign="top" style="padding:0;">
                <table role="presentation" width="295" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:295px;">
                  <tr><td height="30" style="${amountCell}">${money(invoice.subtotal)}</td></tr>
                  <tr><td height="34" style="${amountCell}">${money(invoice.discount)}</td></tr>
                  <tr><td height="32" style="${amountCell}">${money(invoice.shipping)}</td></tr>
                  <tr><td height="36" style="${amountCell}font-size:15px;">${money(invoice.total)}</td></tr>
                </table>
              </td>
            </tr>
            <tr>
              <td colspan="2" height="22" valign="bottom" style="height:22px;padding:0;">
                <table role="presentation" width="673" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                  <tr>
                    <td width="96" align="center" valign="bottom" style="font-size:16px;line-height:16px;font-weight:700;color:${INK};font-family:${FONT};">${pay('efectivo')}</td>
                    <td width="104" align="center" valign="bottom" style="font-size:16px;line-height:16px;font-weight:700;color:${INK};font-family:${FONT};">${pay('transferencia')}</td>
                    <td width="118" align="center" valign="bottom" style="font-size:16px;line-height:16px;font-weight:700;color:${INK};font-family:${FONT};">${pay('nequi')}</td>
                    <td width="355" valign="bottom" style="font-size:16px;line-height:16px;font-weight:700;color:${INK};font-family:${FONT};padding-left:28px;">${pay('tarjeta')}</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td colspan="2" height="22" style="height:22px;line-height:22px;font-size:13px;font-weight:600;color:${INK};font-family:${FONT};padding:0 0 0 108px;">${money(invoice.amountPaid)}</td>
            </tr>
            <tr>
              <td colspan="2" height="30" style="height:30px;line-height:30px;font-size:13px;font-weight:600;color:${INK};font-family:${FONT};padding:0 0 0 158px;">${money(invoice.remaining)}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
    ${invoice.extraHtml ?? ''}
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
