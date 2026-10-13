import { useEffect, useState, type FormEvent } from 'react'
import { formatPrice, MIN_COP, parseOptionalCop } from '@/lib/format'
import { formatSupabaseError } from '@/lib/supabaseError'
import { fetchAdminProducts } from '@/lib/admin'
import { productHasSizes } from '@/lib/products'
import { variantOptionLabel } from '@/lib/variants'
import {
  cancelVendorSale,
  confirmVendorSale,
  fetchVendorSales,
  vendorSaleStatusLabel,
  type VendorSale,
} from '@/lib/vendorSales'
import { fetchVendorsForAdmin, type VendorListItem } from '@/lib/vendorWallet'
import {
  createRetailSale,
  fetchPhysicalStock,
  fetchRetailSales,
  recordInvoiceDelivery,
  retailPaymentLabel,
  retailSaleStatusLabel,
  type InvoiceChannel,
  type InvoiceKind,
  type RetailPaymentMode,
  type RetailSale,
  type RetailSaleLine,
} from '@/lib/retailSales'
import { invoiceWhatsappUrl, openInvoiceWhatsapp } from '@/lib/invoiceShare'
import {
  filledSaleLines,
  invoiceSendBlock,
  invoiceUnitPrice,
  physicalStockKey,
  retailSaleErrorMessage,
} from '@/lib/invoiceSend'
import { formatStoreWhatsapp, STORE_WHATSAPP_LABEL } from '@/lib/storeWhatsapp'
import { fetchCompanySettings } from '@/lib/companySettings'
import { fetchStoreCustomers, recordCustomerPayment, type StoreCustomer } from '@/lib/storeCustomers'
import { emailResultNote, sendSaleInvoiceEmail } from '@/lib/accountEmails'
import type { Product, ProductVariant } from '@/types/database'

type Tab = 'venta' | 'clientes' | 'historial' | 'vendedores'

const emptyLine = { productId: '', variantId: '', quantity: '1' }

export function AdminPhysicalSalesPage() {
  const [tab, setTab] = useState<Tab>('venta')
  const [products, setProducts] = useState<Product[]>([])
  const [customers, setCustomers] = useState<StoreCustomer[]>([])
  const [vendors, setVendors] = useState<VendorListItem[]>([])
  const [retailSales, setRetailSales] = useState<RetailSale[]>([])
  const [vendorSales, setVendorSales] = useState<VendorSale[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [actingId, setActingId] = useState<string | null>(null)

  const [customerId, setCustomerId] = useState('')
  const [vendorId, setVendorId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerEmail, setCustomerEmail] = useState('')
  const [customerAddress, setCustomerAddress] = useState('')
  const [paymentMode, setPaymentMode] = useState<RetailPaymentMode>('contado')
  const [paymentChannel, setPaymentChannel] = useState<InvoiceChannel | ''>('efectivo')
  const [saleKind, setSaleKind] = useState<InvoiceKind>('detal')
  const [discount, setDiscount] = useState('')
  const [shipping, setShipping] = useState('')
  const [amountPaid, setAmountPaid] = useState('')
  const [saleNotes, setSaleNotes] = useState('')
  const [storeWhatsapp, setStoreWhatsapp] = useState(STORE_WHATSAPP_LABEL)
  const [invoiceQuery, setInvoiceQuery] = useState('')
  const [whatsappLink, setWhatsappLink] = useState<string | null>(null)
  const [physicalStock, setPhysicalStock] = useState<Map<string, number> | null>(null)
  const [lines, setLines] = useState([{ ...emptyLine }])

  const [payCustomerId, setPayCustomerId] = useState('')
  const [payAmount, setPayAmount] = useState('')
  const [payNotes, setPayNotes] = useState('')
  const [paySaleId, setPaySaleId] = useState('')

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const [prods, custs, vendorList, retail, vendor] = await Promise.all([
        fetchAdminProducts(),
        fetchStoreCustomers(),
        fetchVendorsForAdmin(),
        fetchRetailSales(),
        fetchVendorSales(),
      ])
      setProducts(prods.filter((p) => p.is_active))
      setCustomers(custs)
      setVendors(vendorList)
      setRetailSales(retail)
      setVendorSales(vendor)
      const stock = await fetchPhysicalStock().catch(() => null)
      setPhysicalStock(stock)
      const company = await fetchCompanySettings().catch(() => null)
      if (company?.phone) setStoreWhatsapp(formatStoreWhatsapp(company.phone))
      if (!payCustomerId && custs[0]) setPayCustomerId(custs[0].id)
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  function productById(id: string) {
    return products.find((p) => p.id === id)
  }

  const wholesalePricing = Boolean(vendorId) || saleKind === 'mayorista'

  function unitPriceForProduct(product: Product): number {
    return invoiceUnitPrice(product, wholesalePricing)
  }

  function unitsAvailable(productId: string, variantId: string | null, catalogStock: number): number {
    if (!physicalStock) return catalogStock
    return physicalStock.get(physicalStockKey(productId, variantId)) ?? 0
  }

  function productUnits(product: Product): number {
    if (productHasSizes(product)) {
      return (product.product_variants ?? []).reduce(
        (sum, variant) => sum + unitsAvailable(product.id, variant.id, variant.stock),
        0
      )
    }
    return unitsAvailable(product.id, null, product.stock)
  }

  function variantsInStock(product: Product): ProductVariant[] {
    return [...(product.product_variants ?? [])]
      .filter((v) => unitsAvailable(product.id, v.id, v.stock) > 0)
      .sort((a, b) => a.sort_order - b.sort_order)
  }

  function buildSaleLines(): RetailSaleLine[] | null {
    const built: RetailSaleLine[] = []
    for (const line of filledSaleLines(lines)) {
      const product = productById(line.productId)
      if (!product) return null
      const qty = Number(line.quantity)
      if (!Number.isFinite(qty) || qty <= 0) return null

      let variant: ProductVariant | null = null
      if (productHasSizes(product)) {
        variant = variantsInStock(product).find((v) => v.id === line.variantId) ?? null
        if (!variant) return null
        if (qty > unitsAvailable(product.id, variant.id, variant.stock)) return null
      } else if (qty > unitsAvailable(product.id, null, product.stock)) {
        return null
      }

      built.push({
        productId: product.id,
        variantId: variant?.id ?? null,
        sizeLabel: variant?.size_label ?? null,
        colorLabel: variant?.color_label ?? null,
        productName: product.name,
        unitPrice: unitPriceForProduct(product),
        quantity: qty,
      })
    }
    return built.length > 0 ? built : null
  }

  async function handleRetailSale(e: FormEvent) {
    e.preventDefault()
    const saleLines = buildSaleLines()
    if (!saleLines) {
      setError(
        physicalStock
          ? 'Revisa productos, variantes y cantidades. Solo se puede facturar lo que hay en bodega física.'
          : 'Revisa productos, variantes y cantidades.'
      )
      return
    }
    const selectedCustomer = customers.find((c) => c.id === customerId)
    const selectedVendor = vendors.find((v) => v.vendor_id === vendorId)
    const phone =
      customerPhone.trim() ||
      selectedCustomer?.phone?.trim() ||
      selectedVendor?.phone?.trim() ||
      ''
    const email =
      customerEmail.trim() ||
      selectedCustomer?.email?.trim() ||
      selectedVendor?.email?.trim() ||
      ''
    const name =
      customerName.trim() ||
      selectedCustomer?.name ||
      selectedVendor?.full_name?.trim() ||
      selectedVendor?.email ||
      ''
    const block = invoiceSendBlock({
      hasParty: Boolean(customerId || vendorId),
      name,
      phone,
      email,
    })
    if (block) {
      setError(block)
      return
    }

    const subtotal = saleLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0)
    const discountValue = Math.min(subtotal, parseOptionalCop(discount) ?? 0)
    const shippingValue = parseOptionalCop(shipping) ?? 0
    const total = Math.max(0, Math.ceil(subtotal - discountValue + shippingValue))
    const whatsappPayload = phone
      ? {
          phone,
          customerName: name,
          lines: saleLines.map((line) => `${line.productName} x${line.quantity}`),
          total,
          notes: saleNotes,
        }
      : null
    const whatsappPopup = whatsappPayload ? window.open(invoiceWhatsappUrl(whatsappPayload), '_blank') : null
    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      const effectiveSaleKind: InvoiceKind = vendorId ? 'mayorista' : saleKind
      const paid = paymentMode === 'credito' ? parseOptionalCop(amountPaid) ?? 0 : null
      const sale = await createRetailSale({
        // El vendedor no es store_customer: se crea/actualiza cliente con sus datos.
        customerId: vendorId ? null : customerId || null,
        customerName: name,
        customerPhone: phone,
        customerEmail: email,
        customerAddress: customerAddress.trim(),
        paymentMode,
        paymentChannel,
        saleKind: effectiveSaleKind,
        discount: parseOptionalCop(discount) ?? 0,
        shipping: parseOptionalCop(shipping) ?? 0,
        amountPaid: paid,
        notes: saleNotes,
        lines: saleLines,
      })
      const mailError = email ? await sendSaleInvoiceEmail('retail', sale.id) : null
      let whatsappOpened = Boolean(whatsappPopup && !whatsappPopup.closed)
      if (whatsappPayload && !whatsappOpened) {
        const popup = openInvoiceWhatsapp(whatsappPayload, whatsappPopup)
        whatsappOpened = Boolean(popup && !popup.closed)
      }
      const shareUrl = whatsappPayload ? invoiceWhatsappUrl(whatsappPayload) : null
      setWhatsappLink(shareUrl)
      try {
        await recordInvoiceDelivery({
          saleId: sale.id,
          sentEmail: Boolean(email) && !mailError,
          sentWhatsapp: whatsappOpened,
        })
      } catch (deliveryErr) {
        console.warn('record_invoice_delivery', deliveryErr)
      }
      const sent = [
        `Factura ${sale.invoiceNumber || ''} registrada y el inventario de los productos ya se descontó.`.trim(),
        email
          ? mailError
            ? `El correo no se pudo enviar (${mailError}).`
            : 'Se envió al correo de la factura.'
          : '',
        phone
          ? whatsappOpened
            ? `Se abrió el chat hacia ${phone}. WhatsApp lo envía la cuenta que esté abierta: para que salga de Eluna tiene que ser ${storeWhatsapp}.`
            : 'La factura quedó guardada. Si no se abrió WhatsApp, usa el enlace de envío o permite ventanas emergentes.'
          : '',
      ]
        .filter(Boolean)
        .join(' ')
      setSuccess(sent)
      setLines([{ ...emptyLine }])
      setSaleNotes('')
      await load()
      setTab('historial')
    } catch (err) {
      whatsappPopup?.close()
      setWhatsappLink(null)
      setError(retailSaleErrorMessage(formatSupabaseError(err)))
    } finally {
      setSubmitting(false)
    }
  }

  function selectParty(value: string) {
    if (!value) {
      setCustomerId('')
      setVendorId('')
      setSaleKind('detal')
      return
    }
    if (value.startsWith('vendor:')) {
      const id = value.slice('vendor:'.length)
      const vendor = vendors.find((v) => v.vendor_id === id)
      setCustomerId('')
      setVendorId(id)
      setSaleKind('mayorista')
      if (!vendor) return
      setCustomerName(vendor.full_name?.trim() || vendor.email)
      setCustomerPhone(vendor.phone ?? '')
      setCustomerEmail(vendor.email)
      return
    }
    const id = value.startsWith('customer:') ? value.slice('customer:'.length) : value
    const customer = customers.find((c) => c.id === id)
    setVendorId('')
    setCustomerId(id)
    setSaleKind('detal')
    if (!customer) return
    setCustomerName(customer.name)
    setCustomerPhone(customer.phone ?? '')
    setCustomerEmail(customer.email ?? '')
  }

  const partyValue = vendorId
    ? `vendor:${vendorId}`
    : customerId
      ? `customer:${customerId}`
      : ''

  async function handleCustomerPayment(e: FormEvent) {
    e.preventDefault()
    if (!payCustomerId) return
    const amount = parseOptionalCop(payAmount)
    if (amount == null) {
      setError(`El abono debe ser al menos ${formatPrice(MIN_COP)}.`)
      return
    }
    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      await recordCustomerPayment({
        customerId: payCustomerId,
        amount,
        notes: payNotes,
        retailSaleId: paySaleId || undefined,
      })
      setSuccess('Abono registrado.')
      setPayAmount('')
      setPayNotes('')
      setPaySaleId('')
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleConfirmVendor(id: string) {
    if (!confirm('¿Confirmar venta del vendedor?')) return
    setActingId(id)
    try {
      await confirmVendorSale(id)
      const mailError = await sendSaleInvoiceEmail('vendor', id)
      setSuccess(emailResultNote(mailError, 'Venta del vendedor confirmada. Factura enviada.'))
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setActingId(null)
    }
  }

  async function handleCancelVendor(id: string) {
    if (!confirm('¿Cancelar apartado del vendedor?')) return
    setActingId(id)
    try {
      await cancelVendorSale(id)
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setActingId(null)
    }
  }

  const creditSales = retailSales.filter((s) => s.payment_mode === 'credito' && s.status === 'activa')

  return (
    <div>
      <div className="section-header">
        <h1>Ventas físicas</h1>
      </div>
      <p className="muted">
        Registra ventas de tienda, crédito a clientes, abonos y apartados de vendedores.
      </p>

      <div className="admin-tabs">
        {(
          [
            ['venta', 'Nueva venta'],
            ['clientes', 'Clientes y abonos'],
            ['historial', 'Historial tienda'],
            ['vendedores', 'Apartados vendedores'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`btn btn-ghost ${tab === id ? 'admin-tab-active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="error-text admin-alert">{error}</p>}
      {success && (
        <p className="success-text admin-alert">
          {success}{' '}
          {whatsappLink && (
            <a href={whatsappLink} target="_blank" rel="noreferrer">
              Enviar factura por WhatsApp
            </a>
          )}
        </p>
      )}
      {loading && <p className="muted">Cargando…</p>}

      {tab === 'venta' && !loading && (
        <form className="form admin-form admin-form-wide" noValidate onSubmit={handleRetailSale}>
          <h2>Nueva factura (sin venta online)</h2>
          <p className="muted small">
            Al guardar se descuenta el inventario. El correo sale al correo de la factura. El WhatsApp abre el chat
            al teléfono de la factura; el mensaje sale de Eluna solo si la sesión abierta es el número registrado en
            el aplicativo ({storeWhatsapp}). Hace falta correo o WhatsApp.
          </p>

          <div className="form-row">
            <label>
              Cliente o vendedor
              <select value={partyValue} onChange={(e) => selectParty(e.target.value)}>
                <option value="">— Nuevo cliente —</option>
                {customers.length > 0 && (
                  <optgroup label="Clientes">
                    {customers.map((c) => (
                      <option key={c.id} value={`customer:${c.id}`}>
                        {c.name} {c.balance_owed > 0 ? `(${formatPrice(c.balance_owed)} debe)` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
                {vendors.length > 0 && (
                  <optgroup label="Vendedores (precio mayorista)">
                    {vendors.map((v) => (
                      <option key={v.vendor_id} value={`vendor:${v.vendor_id}`}>
                        {v.full_name || v.email}
                        {v.balance_owed > 0 ? ` (${formatPrice(v.balance_owed)} debe)` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
            <label>
              Nombre
              <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            </label>
            <label>
              WhatsApp (teléfono de la factura)
              <input
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="300 000 0000"
              />
            </label>
            <label>
              Correo
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="cliente@correo.com"
              />
            </label>
            <label>
              Dirección
              <input value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} />
            </label>
          </div>

          <div className="form-row">
            <label>
              Cobro
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as RetailPaymentMode)}
              >
                <option value="contado">Pagada completa</option>
                <option value="credito">Con saldo / abono</option>
              </select>
            </label>
            <label>
              Medio de pago
              <select
                value={paymentChannel}
                onChange={(e) => setPaymentChannel(e.target.value as InvoiceChannel)}
              >
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
                <option value="nequi">Nequi / Daviplata</option>
                <option value="tarjeta">Tarjeta</option>
              </select>
            </label>
            <label>
              Tipo de venta
              <select
                value={saleKind}
                onChange={(e) => setSaleKind(e.target.value as InvoiceKind)}
                disabled={Boolean(vendorId)}
              >
                <option value="detal">Detal</option>
                <option value="mayorista">Mayorista</option>
              </select>
            </label>
          </div>
          {wholesalePricing && (
            <p className="muted small">
              {vendorId
                ? 'Vendedor seleccionado: los productos se liquidan a precio mayorista.'
                : 'Venta mayorista: los productos usan el precio de vendedor.'}
            </p>
          )}
          <div className="form-row">
            <label>
              Descuento
              <input value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="numeric" />
            </label>
            <label>
              Envío
              <input value={shipping} onChange={(e) => setShipping(e.target.value)} inputMode="numeric" />
            </label>
            {paymentMode === 'credito' && (
              <label>
                Abono ahora
                <input value={amountPaid} onChange={(e) => setAmountPaid(e.target.value)} inputMode="numeric" />
              </label>
            )}
            <label>
              Observaciones
              <input value={saleNotes} onChange={(e) => setSaleNotes(e.target.value)} />
            </label>
          </div>
          <h3>Productos</h3>
          {lines.map((line, idx) => {
            const product = productById(line.productId)
            const variants = product ? variantsInStock(product) : []
            return (
              <div key={idx} className="form-row admin-sale-line">
                <label>
                  Producto
                  <select
                    value={line.productId}
                    onChange={(e) => {
                      const pid = e.target.value
                      const p = productById(pid)
                      const v = p && productHasSizes(p) ? variantsInStock(p)[0]?.id ?? '' : ''
                      setLines((rows) =>
                        rows.map((r, i) =>
                          i === idx ? { ...r, productId: pid, variantId: v } : r
                        )
                      )
                    }}
                  >
                    <option value="">Seleccionar…</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {formatPrice(unitPriceForProduct(p))}
                        {wholesalePricing ? ' (mayorista)' : ''}
                        {physicalStock ? ` · ${productUnits(p)} en bodega` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                {product && productHasSizes(product) && (
                  <label>
                    Variante
                    <select
                      value={line.variantId}
                      onChange={(e) =>
                        setLines((rows) =>
                          rows.map((r, i) =>
                            i === idx ? { ...r, variantId: e.target.value } : r
                          )
                        )
                      }
                    >
                      {variants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {variantOptionLabel(v)} ({unitsAvailable(product.id, v.id, v.stock)} uds.)
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Cant.
                  <input
                    type="number"
                    min={1}
                    required
                    value={line.quantity}
                    onChange={(e) =>
                      setLines((rows) =>
                        rows.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r))
                      )
                    }
                  />
                </label>
              </div>
            )
          })}
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setLines((rows) => [...rows, { ...emptyLine }])}
          >
            + Otro producto
          </button>

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Guardando…' : 'Guardar y enviar factura'}
          </button>
        </form>
      )}

      {tab === 'clientes' && !loading && (
        <div className="admin-vendor-panels">
          <div className="admin-card">
            <h2>Clientes con cartera</h2>
            {customers.length === 0 ? (
              <p className="muted">Sin clientes. Se crean al registrar la primera venta a crédito.</p>
            ) : (
              <ul className="admin-customer-list">
                {customers.map((c) => (
                  <li key={c.id}>
                    <strong>{c.name}</strong>
                    {c.phone && <span className="muted small"> · {c.phone}</span>}
                    <span className={`tag ${c.balance_owed > 0 ? 'tag-warn' : 'tag-ok'}`}>
                      {c.balance_owed > 0 ? formatPrice(c.balance_owed) : 'Al día'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <form className="form admin-form admin-card" onSubmit={handleCustomerPayment}>
            <h2>Registrar abono</h2>
            <label>
              Cliente
              <select
                required
                value={payCustomerId}
                onChange={(e) => setPayCustomerId(e.target.value)}
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — debe {formatPrice(c.balance_owed)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Venta a crédito (opcional)
              <select value={paySaleId} onChange={(e) => setPaySaleId(e.target.value)}>
                <option value="">Abono general a cartera</option>
                {creditSales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.customer_full_name || s.customer_name} — {formatPrice(s.total - s.amount_paid)}{' '}
                    pendiente
                  </option>
                ))}
              </select>
            </label>
            <label>
              Monto
              <input
                type="number"
                min={MIN_COP}
                step={1}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
              />
            </label>
            <label>
              Notas
              <input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} />
            </label>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              Registrar abono
            </button>
          </form>
        </div>
      )}

      {tab === 'historial' && !loading && (
        <div className="admin-order-list">
          <label>
            Buscar factura
            <input
              value={invoiceQuery}
              onChange={(e) => setInvoiceQuery(e.target.value)}
              placeholder="Consecutivo, cliente, teléfono o correo"
            />
          </label>
          {retailSales.length === 0 && <p className="muted">Sin facturas registradas.</p>}
          {retailSales
            .filter((sale) => {
              const q = invoiceQuery.trim().toLowerCase()
              if (!q) return true
              return [sale.invoice_number, sale.customer_name, sale.customer_full_name, sale.customer_phone, sale.customer_email]
                .some((value) => (value ?? '').toLowerCase().includes(q))
            })
            .map((sale) => (
            <article key={sale.id} className="admin-card admin-order-card">
              <div className="admin-order-head">
                <div>
                  <strong>{sale.invoice_number || 'Sin consecutivo'}</strong>
                  <p className="muted small">
                    {sale.customer_full_name || sale.customer_name || 'Cliente'} ·{' '}
                    {new Date(sale.created_at).toLocaleString('es-CO')} ·{' '}
                    {retailPaymentLabel(sale.payment_mode)}
                  </p>
                  <p className="muted small">
                    {sale.customer_phone || 'Sin WhatsApp'}
                    {sale.customer_email ? ` · ${sale.customer_email}` : ''}
                    {' · '}
                    {sale.sent_email ? 'Correo enviado' : 'Sin correo'}
                    {' · '}
                    {sale.sent_whatsapp ? 'WhatsApp abierto' : 'Sin WhatsApp'}
                  </p>
                </div>
                <span className="tag tag-info">{retailSaleStatusLabel(sale.status)}</span>
              </div>
              <ul className="admin-order-items">
                {sale.items.map((item) => (
                  <li key={item.id}>
                    {item.product_name} × {item.quantity} — {formatPrice(item.line_total)}
                  </li>
                ))}
              </ul>
              <p>
                Total {formatPrice(sale.total)}
                {sale.payment_mode === 'credito' && (
                  <> · Pagado {formatPrice(sale.amount_paid)} · Pendiente {formatPrice(sale.total - sale.amount_paid)}</>
                )}
              </p>
            </article>
          ))}
        </div>
      )}

      {tab === 'vendedores' && !loading && (
        <div className="admin-order-list">
          {vendorSales.map((sale) => (
            <article key={sale.id} className="admin-card admin-order-card">
              <div className="admin-order-head">
                <div>
                  <strong>{sale.customer_name || 'Apartado vendedor'}</strong>
                  <p className="muted small">
                    {sale.vendor_name} · {new Date(sale.created_at).toLocaleString('es-CO')}
                  </p>
                </div>
                <span className="tag tag-warn">{vendorSaleStatusLabel(sale.status)}</span>
              </div>
              <p>Total vendedor: {formatPrice(sale.total)}</p>
              {sale.status === 'apartado' && (
                <div className="admin-card-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={actingId === sale.id}
                    onClick={() => handleConfirmVendor(sale.id)}
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={actingId === sale.id}
                    onClick={() => handleCancelVendor(sale.id)}
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
