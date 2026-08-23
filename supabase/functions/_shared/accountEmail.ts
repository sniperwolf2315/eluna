import { type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { escapeHtml, formatCop } from './resendMail.ts'
import { buildCustomerWelcome } from './customerWelcome.ts'
import { siteUrl } from './mailer.ts'

export type SaleSource = 'retail' | 'vendor'

type InvoiceItem = {
  product_code: string
  product_name: string
  quantity: number
  unit_price: number
  line_total: number
}

type CompanyBlock = {
  tradeName: string
  legalName: string | null
  nit: string | null
  address: string | null
  city: string | null
  phone: string | null
  email: string | null
  logoUrl: string
}

export type SaleInvoice = {
  id: string
  sourceLabel: string
  customerName: string
  customerPhone: string
  customerEmail: string
  customerContact: string
  paymentLabel: string
  isCredit: boolean
  amountPaid: number
  remaining: number
  createdAt: string
  total: number
  notes: string | null
  items: InvoiceItem[]
  extraRecipients: string[]
  company: CompanyBlock
}

function itemDescription(row: {
  product_name: string
  size_label?: string | null
  color_label?: string | null
}): string {
  const extras = [row.size_label, row.color_label].filter(Boolean)
  return extras.length ? `${row.product_name} (${extras.join(' / ')})` : row.product_name
}

function productCode(row: { product_id?: string | null; products?: { slug?: string | null } | { slug?: string | null }[] | null }): string {
  const nested = Array.isArray(row.products) ? row.products[0] : row.products
  const slug = String(nested?.slug ?? '').trim()
  if (slug) return slug
  const id = String(row.product_id ?? '')
  return id ? id.slice(0, 8).toUpperCase() : '—'
}

async function fetchCompanyBlock(adminClient: SupabaseClient): Promise<CompanyBlock> {
  const { data } = await adminClient
    .from('company_settings')
    .select('trade_name, legal_name, nit, address, city, phone, email, logo_url')
    .eq('is_singleton', true)
    .maybeSingle()
  const fallbackLogo = `${siteUrl().replace(/\/$/, '')}/images/eluna-logo-icon.png`
  return {
    tradeName: String(data?.trade_name ?? 'ELUNA'),
    legalName: data?.legal_name ? String(data.legal_name) : null,
    nit: data?.nit ? String(data.nit) : null,
    address: data?.address ? String(data.address) : null,
    city: data?.city ? String(data.city) : null,
    phone: data?.phone ? String(data.phone) : null,
    email: data?.email ? String(data.email) : null,
    logoUrl: String(data?.logo_url ?? '').trim() || fallbackLogo,
  }
}

export async function fetchSaleInvoice(
  adminClient: SupabaseClient,
  source: SaleSource,
  saleId: string
): Promise<SaleInvoice> {
  const company = await fetchCompanyBlock(adminClient)

  if (source === 'retail') {
    const { data, error } = await adminClient
      .from('retail_sales')
      .select(
        'id, customer_id, customer_name, customer_phone, payment_mode, status, total, amount_paid, notes, created_at, retail_sale_items(product_id, product_name, size_label, color_label, quantity, unit_price, line_total, products(slug))'
      )
      .eq('id', saleId)
      .maybeSingle()
    if (error || !data) throw new Error('Venta física no encontrada')

    let customerEmail = ''
    let customerName = String(data.customer_name || '').trim()
    let customerPhone = String(data.customer_phone || '').trim()
    if (data.customer_id) {
      const { data: customer } = await adminClient
        .from('store_customers')
        .select('email, name, phone')
        .eq('id', data.customer_id)
        .maybeSingle()
      customerEmail = String(customer?.email ?? '').trim()
      if (!customerName) customerName = String(customer?.name ?? '').trim()
      if (!customerPhone) customerPhone = String(customer?.phone ?? '').trim()
    }

    const total = Number(data.total)
    const amountPaid = Number(data.amount_paid ?? (data.payment_mode === 'contado' ? total : 0))
    const remaining = Math.max(0, total - amountPaid)

    return {
      id: data.id,
      sourceLabel: 'Venta física tienda',
      customerName: customerName || 'Cliente',
      customerPhone,
      customerEmail,
      customerContact: [customerPhone, customerEmail].filter(Boolean).join(' · '),
      paymentLabel: data.payment_mode === 'credito' ? 'Crédito' : 'Contado',
      isCredit: data.payment_mode === 'credito',
      amountPaid,
      remaining,
      createdAt: data.created_at,
      total,
      notes: data.notes,
      items: (data.retail_sale_items ?? []).map((row) => ({
        product_code: productCode(row),
        product_name: itemDescription(row),
        quantity: Number(row.quantity),
        unit_price: Number(row.unit_price),
        line_total: Number(row.line_total),
      })),
      extraRecipients: customerEmail ? [customerEmail] : [],
      company,
    }
  }

  const { data, error } = await adminClient
    .from('vendor_sales')
    .select(
      'id, vendor_id, customer_name, customer_phone, total, notes, created_at, vendor_sale_items(product_id, product_name, size_label, color_label, quantity, unit_price, line_total, products(slug))'
    )
    .eq('id', saleId)
    .maybeSingle()
  if (error || !data) throw new Error('Venta de vendedor no encontrada')

  const { data: vendorUser } = await adminClient.auth.admin.getUserById(data.vendor_id)
  const vendorEmail = vendorUser.user?.email ?? ''
  const { data: vendorProfile } = await adminClient
    .from('profiles')
    .select('full_name')
    .eq('id', data.vendor_id)
    .maybeSingle()

  const customerName = String(data.customer_name || '').trim() || 'Cliente'
  const customerPhone = String(data.customer_phone || '').trim()
  const total = Number(data.total)

  return {
    id: data.id,
    sourceLabel: `Venta vendedor (${vendorProfile?.full_name || vendorEmail || 'vendedor'})`,
    customerName,
    customerPhone,
    customerEmail: '',
    customerContact: customerPhone || '—',
    paymentLabel: 'Confirmada',
    isCredit: false,
    amountPaid: total,
    remaining: 0,
    createdAt: data.created_at,
    total,
    notes: data.notes,
    items: (data.vendor_sale_items ?? []).map((row) => ({
      product_code: productCode(row),
      product_name: itemDescription(row),
      quantity: Number(row.quantity),
      unit_price: Number(row.unit_price),
      line_total: Number(row.line_total),
    })),
    extraRecipients: vendorEmail ? [vendorEmail] : [],
    company,
  }
}

export function buildSaleInvoiceEmail(invoice: SaleInvoice) {
  const welcome = buildCustomerWelcome({
    name: invoice.customerName,
    phone: invoice.customerPhone,
    email: invoice.customerEmail,
  })
  const companyLines = [
    invoice.company.legalName || invoice.company.tradeName,
    invoice.company.nit ? `NIT ${invoice.company.nit}` : null,
    [invoice.company.address, invoice.company.city].filter(Boolean).join(', ') || null,
    invoice.company.phone,
    invoice.company.email,
  ].filter(Boolean) as string[]

  const itemsHtml = invoice.items
    .map(
      (item) =>
        `<tr>
          <td style="padding:8px 6px 8px 0; border-bottom:1px solid #ece7fa; font-size:13px;">${escapeHtml(item.product_code)}</td>
          <td style="padding:8px 6px; border-bottom:1px solid #ece7fa;">${escapeHtml(item.product_name)}</td>
          <td style="padding:8px 6px; border-bottom:1px solid #ece7fa; text-align:center;">${item.quantity}</td>
          <td style="padding:8px 6px; border-bottom:1px solid #ece7fa; text-align:right;">${formatCop(item.unit_price)}</td>
          <td style="padding:8px 0 8px 6px; border-bottom:1px solid #ece7fa; text-align:right;">${formatCop(item.line_total)}</td>
        </tr>`
    )
    .join('')

  const creditHtml = invoice.isCredit
    ? `<div style="background:#f7f4ff; border:1px solid #e6dffc; border-radius:12px; padding:14px; margin:12px 0 0;">
        <p style="margin:0 0 4px;"><strong>Tipo de pago:</strong> ${escapeHtml(invoice.paymentLabel)}</p>
        <p style="margin:0 0 4px;"><strong>Valor pagado:</strong> ${formatCop(invoice.amountPaid)}</p>
        <p style="margin:0;"><strong>Saldo pendiente:</strong> ${formatCop(invoice.remaining)}</p>
      </div>`
    : `<p style="margin:12px 0 0;"><strong>Tipo de pago:</strong> ${escapeHtml(invoice.paymentLabel)}</p>`

  const html = `
  <div style="font-family:Segoe UI, Arial, sans-serif; max-width:640px; margin:0 auto; color:#1a1625;">
    <table width="100%" style="border-collapse:collapse; margin-bottom:18px;">
      <tr>
        <td style="width:56px; vertical-align:middle; padding:0 12px 0 0;">
          <img src="${escapeHtml(invoice.company.logoUrl)}" alt="ELUNA" width="48" height="48" style="display:block; border-radius:10px;" />
        </td>
        <td style="vertical-align:middle; padding:0;">
          <p style="margin:0; letter-spacing:0.16em; font-size:13px; color:#6b5e52;">ELUNA</p>
          <p style="margin:2px 0 0; font-size:12px; color:#8a7a68; line-height:1.45;">${companyLines.map(escapeHtml).join('<br/>')}</p>
        </td>
      </tr>
    </table>
    ${welcome.html}
    <h2 style="margin:0 0 8px; font-size:18px;">Tu comprobante de venta</h2>
    <p style="margin:0 0 12px; color:#4d4960; font-size:13px;">${escapeHtml(invoice.sourceLabel)}</p>
    <p style="margin:0 0 4px; font-size:13px;"><strong>Folio:</strong> ${escapeHtml(invoice.id.slice(0, 8).toUpperCase())}</p>
    <p style="margin:0 0 16px; font-size:13px;"><strong>Fecha:</strong> ${new Date(invoice.createdAt).toLocaleString('es-CO')}</p>
    <table width="100%" style="border-collapse:collapse; margin-bottom:12px;">
      <thead>
        <tr>
          <th style="text-align:left; padding:8px 6px 8px 0; font-size:12px; color:#6b5e52;">Código</th>
          <th style="text-align:left; padding:8px 6px; font-size:12px; color:#6b5e52;">Descripción</th>
          <th style="text-align:center; padding:8px 6px; font-size:12px; color:#6b5e52;">Cant.</th>
          <th style="text-align:right; padding:8px 6px; font-size:12px; color:#6b5e52;">Vlr. unitario</th>
          <th style="text-align:right; padding:8px 0 8px 6px; font-size:12px; color:#6b5e52;">Total</th>
        </tr>
      </thead>
      <tbody>${itemsHtml}</tbody>
    </table>
    <p style="margin:8px 0 0; font-size:18px;"><strong>Valor total: ${formatCop(invoice.total)}</strong></p>
    ${creditHtml}
    ${invoice.notes ? `<p style="margin:12px 0 0; color:#4d4960;"><strong>Notas:</strong> ${escapeHtml(invoice.notes)}</p>` : ''}
    <p style="margin:20px 0 0; font-size:12px; color:#6b5e52;">Este comprobante es de control interno de Eluna. No sustituye factura electrónica DIAN.</p>
  </div>`

  const text = `ELUNA
${companyLines.join('\n')}

${welcome.text}
Comprobante de venta
Folio: ${invoice.id.slice(0, 8).toUpperCase()}
Cliente: ${invoice.customerName}
Pago: ${invoice.paymentLabel}
Total: ${formatCop(invoice.total)}
${invoice.isCredit ? `Pagado: ${formatCop(invoice.amountPaid)}\nSaldo: ${formatCop(invoice.remaining)}\n` : ''}
`

  return {
    subject: `Hola ${invoice.customerName.split(/\s+/)[0] || invoice.customerName}, tu comprobante ELUNA`,
    html,
    text,
  }
}

export type VendorStatement = {
  vendorName: string
  vendorEmail: string
  paymentAmount: number
  paymentNotes: string | null
  balanceOwed: number
  creditLimit: number | null
  ledger: Array<{
    created_at: string
    entry_type: string
    amount: number
    balance_after: number
    description: string | null
  }>
}

function ledgerLabel(type: string): string {
  if (type === 'abono') return 'Abono'
  if (type === 'asignacion') return 'Asignación'
  if (type === 'venta') return 'Venta'
  if (type === 'ajuste') return 'Ajuste'
  return type
}

export function balanceStatus(balanceOwed: number): { label: string; detail: string } {
  if (balanceOwed < 0) {
    return {
      label: 'Saldo a favor',
      detail: `Eluna te debe ${formatCop(Math.abs(balanceOwed))}.`,
    }
  }
  if (balanceOwed === 0) {
    return { label: 'Al día', detail: 'No tienes deuda pendiente con Eluna.' }
  }
  return {
    label: 'Deuda pendiente',
    detail: `Saldo por pagar: ${formatCop(balanceOwed)}.`,
  }
}

export async function fetchVendorStatement(
  adminClient: SupabaseClient,
  vendorId: string,
  paymentAmount: number,
  paymentNotes: string | null
): Promise<VendorStatement> {
  const { data: account, error: accountError } = await adminClient
    .from('vendor_accounts')
    .select('vendor_id, balance_owed, credit_limit')
    .eq('vendor_id', vendorId)
    .maybeSingle()
  if (accountError || !account) throw new Error('Cuenta del vendedor no encontrada')

  const { data: vendorUser, error: userError } = await adminClient.auth.admin.getUserById(vendorId)
  if (userError || !vendorUser.user?.email) throw new Error('El vendedor no tiene correo')

  const { data: profile } = await adminClient
    .from('profiles')
    .select('full_name')
    .eq('id', vendorId)
    .maybeSingle()

  const { data: ledger, error: ledgerError } = await adminClient
    .from('vendor_ledger')
    .select('created_at, entry_type, amount, balance_after, description')
    .eq('vendor_id', vendorId)
    .order('created_at', { ascending: false })
    .limit(20)
  if (ledgerError) throw ledgerError

  return {
    vendorName: profile?.full_name || vendorUser.user.email,
    vendorEmail: vendorUser.user.email,
    paymentAmount,
    paymentNotes,
    balanceOwed: Number(account.balance_owed),
    creditLimit: account.credit_limit != null ? Number(account.credit_limit) : null,
    ledger: (ledger ?? []) as VendorStatement['ledger'],
  }
}

export function buildVendorStatementEmail(statement: VendorStatement) {
  const status = balanceStatus(statement.balanceOwed)
  const ledgerHtml = statement.ledger
    .map(
      (row) =>
        `<tr>
          <td style="padding:6px 0; border-bottom:1px solid #ece7fa;">${new Date(row.created_at).toLocaleString('es-CO')}</td>
          <td style="padding:6px 0; border-bottom:1px solid #ece7fa;">${escapeHtml(ledgerLabel(row.entry_type))}</td>
          <td style="padding:6px 0; border-bottom:1px solid #ece7fa;">${escapeHtml(row.description || '—')}</td>
          <td style="padding:6px 0; border-bottom:1px solid #ece7fa; text-align:right;">${row.amount < 0 ? '−' : '+'}${formatCop(Math.abs(Number(row.amount)))}</td>
        </tr>`
    )
    .join('')

  const html = `
  <div style="font-family:Segoe UI, Arial, sans-serif; max-width:640px; margin:0 auto; color:#1a1625;">
    <p style="margin:0 0 4px; letter-spacing:0.12em; font-size:12px; color:#6b5e52;">ELUNA</p>
    <h2 style="margin:0 0 8px;">Extracto de cuenta</h2>
    <p style="margin:0 0 16px; color:#4d4960;">Hola ${escapeHtml(statement.vendorName)}, registramos un abono en tu cartera.</p>
    <div style="background:#f7f4ff; border:1px solid #e6dffc; border-radius:12px; padding:14px; margin-bottom:16px;">
      <p style="margin:0 0 4px;"><strong>Abono recibido:</strong> ${formatCop(statement.paymentAmount)}</p>
      ${statement.paymentNotes ? `<p style="margin:0 0 4px;"><strong>Nota:</strong> ${escapeHtml(statement.paymentNotes)}</p>` : ''}
      <p style="margin:0 0 4px;"><strong>Estado:</strong> ${escapeHtml(status.label)}</p>
      <p style="margin:0;"><strong>${escapeHtml(status.detail)}</strong></p>
      ${
        statement.creditLimit != null
          ? `<p style="margin:8px 0 0;"><strong>Cupo:</strong> ${formatCop(statement.creditLimit)}</p>`
          : ''
      }
    </div>
    <h3 style="margin:16px 0 8px; font-size:16px;">Últimos movimientos</h3>
    <table width="100%" style="border-collapse:collapse;">
      <thead>
        <tr>
          <th style="text-align:left; padding:6px 0;">Fecha</th>
          <th style="text-align:left; padding:6px 0;">Tipo</th>
          <th style="text-align:left; padding:6px 0;">Detalle</th>
          <th style="text-align:right; padding:6px 0;">Monto</th>
        </tr>
      </thead>
      <tbody>${ledgerHtml || '<tr><td colspan="4">Sin movimientos</td></tr>'}</tbody>
    </table>
    <p style="margin:20px 0 0; font-size:12px; color:#6b5e52;">Conserva este extracto para control de tu cartera con Eluna.</p>
  </div>`

  const text = `Eluna — Extracto de cuenta
Abono: ${formatCop(statement.paymentAmount)}
${status.label}: ${status.detail}
`

  return {
    subject: `Extracto Eluna — ${status.label} ${formatCop(Math.abs(statement.balanceOwed))}`,
    html,
    text,
  }
}

export type InventoryNoticeKind = 'entrega' | 'devolucion'

export type InventoryNotice = {
  kind: InventoryNoticeKind
  vendorName: string
  vendorEmail: string
  productName: string
  variantLabel: string
  quantity: number
  unitCost: number
  lineTotal: number
  notes: string | null
  balanceOwed: number
  stock: Array<{
    product_name: string
    variant_label: string
    quantity: number
    unit_cost: number
  }>
}

export async function fetchInventoryNotice(
  adminClient: SupabaseClient,
  input: {
    kind: InventoryNoticeKind
    vendorId: string
    productId: string
    variantId: string | null
    quantity: number
    notes?: string | null
  }
): Promise<InventoryNotice> {
  const { data: vendorUser, error: userError } = await adminClient.auth.admin.getUserById(
    input.vendorId
  )
  if (userError || !vendorUser.user?.email) throw new Error('El vendedor no tiene correo')

  const { data: profile } = await adminClient
    .from('profiles')
    .select('full_name')
    .eq('id', input.vendorId)
    .maybeSingle()

  const { data: product, error: productError } = await adminClient
    .from('products')
    .select('name, vendor_price, price')
    .eq('id', input.productId)
    .maybeSingle()
  if (productError || !product) throw new Error('Producto no encontrado')

  let variantLabel = 'Único'
  if (input.variantId) {
    const { data: variant } = await adminClient
      .from('product_variants')
      .select('size_label, color_label')
      .eq('id', input.variantId)
      .maybeSingle()
    const parts = [variant?.size_label, variant?.color_label].filter(Boolean)
    if (parts.length) variantLabel = parts.join(' / ')
  }

  let stockQuery = adminClient
    .from('vendor_stock')
    .select('unit_cost')
    .eq('vendor_id', input.vendorId)
    .eq('product_id', input.productId)
  stockQuery = input.variantId
    ? stockQuery.eq('variant_id', input.variantId)
    : stockQuery.is('variant_id', null)
  const { data: stockRow } = await stockQuery.maybeSingle()

  const unitCost = Number(
    stockRow?.unit_cost ?? product.vendor_price ?? product.price ?? 0
  )
  const lineTotal = unitCost * input.quantity

  const { data: account } = await adminClient
    .from('vendor_accounts')
    .select('balance_owed')
    .eq('vendor_id', input.vendorId)
    .maybeSingle()

  const { data: stock } = await adminClient
    .from('vendor_stock')
    .select('quantity, unit_cost, product_id, variant_id')
    .eq('vendor_id', input.vendorId)
    .gt('quantity', 0)

  const stockLines = await Promise.all(
    (stock ?? []).map(async (row) => {
      const { data: p } = await adminClient
        .from('products')
        .select('name')
        .eq('id', row.product_id)
        .maybeSingle()
      let label = 'Único'
      if (row.variant_id) {
        const { data: v } = await adminClient
          .from('product_variants')
          .select('size_label, color_label')
          .eq('id', row.variant_id)
          .maybeSingle()
        const parts = [v?.size_label, v?.color_label].filter(Boolean)
        if (parts.length) label = parts.join(' / ')
      }
      return {
        product_name: p?.name || 'Producto',
        variant_label: label,
        quantity: Number(row.quantity),
        unit_cost: Number(row.unit_cost),
      }
    })
  )

  return {
    kind: input.kind,
    vendorName: profile?.full_name || vendorUser.user.email,
    vendorEmail: vendorUser.user.email,
    productName: product.name,
    variantLabel,
    quantity: input.quantity,
    unitCost,
    lineTotal,
    notes: input.notes ?? null,
    balanceOwed: Number(account?.balance_owed ?? 0),
    stock: stockLines,
  }
}

export function buildInventoryNoticeEmail(notice: InventoryNotice) {
  const isReturn = notice.kind === 'devolucion'
  const title = isReturn ? 'Devolución de inventario' : 'Entrega de inventario'
  const lead = isReturn
    ? `Hola ${notice.vendorName}, registramos la devolución de mercancía a Eluna.`
    : `Hola ${notice.vendorName}, te asignamos o entregamos mercancía en custodia.`
  const valueLabel = isReturn
    ? 'Valor de la mercancía devuelta'
    : 'Deuda que representa este movimiento'
  const status = balanceStatus(notice.balanceOwed)
  const stockHtml =
    notice.stock.length === 0
      ? '<tr><td colspan="4">Sin inventario en custodia</td></tr>'
      : notice.stock
          .map(
            (row) =>
              `<tr>
                <td style="padding:6px 0; border-bottom:1px solid #ece7fa;">${escapeHtml(row.product_name)}</td>
                <td style="padding:6px 0; border-bottom:1px solid #ece7fa;">${escapeHtml(row.variant_label)}</td>
                <td style="padding:6px 0; border-bottom:1px solid #ece7fa; text-align:center;">${row.quantity}</td>
                <td style="padding:6px 0; border-bottom:1px solid #ece7fa; text-align:right;">${formatCop(row.unit_cost * row.quantity)}</td>
              </tr>`
          )
          .join('')

  const html = `
  <div style="font-family:Segoe UI, Arial, sans-serif; max-width:640px; margin:0 auto; color:#1a1625;">
    <p style="margin:0 0 4px; letter-spacing:0.12em; font-size:12px; color:#6b5e52;">ELUNA</p>
    <h2 style="margin:0 0 8px;">${title}</h2>
    <p style="margin:0 0 16px; color:#4d4960;">${escapeHtml(lead)}</p>
    <div style="background:#f7f4ff; border:1px solid #e6dffc; border-radius:12px; padding:14px; margin-bottom:16px;">
      <p style="margin:0 0 4px;"><strong>Producto:</strong> ${escapeHtml(notice.productName)} · ${escapeHtml(notice.variantLabel)}</p>
      <p style="margin:0 0 4px;"><strong>Cantidad:</strong> ${notice.quantity}</p>
      <p style="margin:0 0 4px;"><strong>Costo unitario:</strong> ${formatCop(notice.unitCost)}</p>
      <p style="margin:0 0 4px;"><strong>${valueLabel}:</strong> ${formatCop(notice.lineTotal)}</p>
      <p style="margin:8px 0 0;"><strong>Estado de cartera:</strong> ${escapeHtml(status.label)} — ${escapeHtml(status.detail)}</p>
      ${notice.notes ? `<p style="margin:8px 0 0;"><strong>Notas:</strong> ${escapeHtml(notice.notes)}</p>` : ''}
    </div>
    <h3 style="margin:16px 0 8px; font-size:16px;">Inventario actual en tu poder</h3>
    <table width="100%" style="border-collapse:collapse;">
      <thead>
        <tr>
          <th style="text-align:left; padding:6px 0;">Producto</th>
          <th style="text-align:left; padding:6px 0;">Talla / color</th>
          <th style="text-align:center; padding:6px 0;">Cant.</th>
          <th style="text-align:right; padding:6px 0;">Valor</th>
        </tr>
      </thead>
      <tbody>${stockHtml}</tbody>
    </table>
    <p style="margin:20px 0 0; font-size:12px; color:#6b5e52;">La mercancía queda en custodia. Este correo es un resumen de control, no factura electrónica DIAN.</p>
  </div>`

  const text = `Eluna — ${title}
${notice.productName} · ${notice.variantLabel} x ${notice.quantity}
${valueLabel}: ${formatCop(notice.lineTotal)}
${status.label}: ${status.detail}
`

  return {
    subject: `${title} Eluna — ${notice.productName} (${formatCop(notice.lineTotal)})`,
    html,
    text,
  }
}
