import { useEffect, useState, type FormEvent } from 'react'
import { formatPrice, MIN_COP, parseOptionalCop } from '@/lib/format'
import { formatSupabaseError } from '@/lib/supabaseError'
import { fetchAdminProducts } from '@/lib/admin'
import { productHasSizes } from '@/lib/products'
import { variantOptionLabel } from '@/lib/variants'
import {
  emailResultNote,
  sendVendorInventoryEmail,
  sendVendorStatementEmail,
} from '@/lib/accountEmails'
import {
  deliverVendorPhysicalStock,
  fetchVendorPhysicalDeliveries,
  type VendorPhysicalDelivery,
} from '@/lib/vendorSales'
import {
  assignVendorCustomCharge,
  assignVendorStock,
  fetchVendorStock,
  fetchVendorsForAdmin,
  fetchVendorWallet,
  filterLedgerByDay,
  ledgerTypeLabel,
  printVendorBalanceInvoice,
  recordVendorPayment,
  updateVendorCreditLimit,
  updateVendorLedgerEntry,
  walletStatusLabel,
  type VendorLedgerEntry,
  type VendorListItem,
  type VendorStockLine,
} from '@/lib/vendorWallet'
import { IconButton } from '@/components/IconButton'
import type { Product } from '@/types/database'

function stockLabel(line: VendorStockLine): string {
  if (line.size_label || line.color_label) {
    return variantOptionLabel({
      size_label: line.size_label,
      color_label: line.color_label,
    } as { size_label: string; color_label: string })
  }
  return 'Único'
}

export function AdminVendorPanelPage() {
  const [vendors, setVendors] = useState<VendorListItem[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [vendorId, setVendorId] = useState('')
  const [stock, setStock] = useState<VendorStockLine[]>([])
  const [wallet, setWallet] = useState<Awaited<ReturnType<typeof fetchVendorWallet>> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [assignProductId, setAssignProductId] = useState('')
  const [assignVariantId, setAssignVariantId] = useState('')
  const [assignQty, setAssignQty] = useState('1')
  const [assignNotes, setAssignNotes] = useState('')

  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentNotes, setPaymentNotes] = useState('')

  const [creditLimit, setCreditLimit] = useState('')
  const [pendingDeliveries, setPendingDeliveries] = useState<VendorPhysicalDelivery[]>([])
  const [deliveringId, setDeliveringId] = useState<string | null>(null)

  const [customAmount, setCustomAmount] = useState('')
  const [customDescription, setCustomDescription] = useState('')

  const [editingEntry, setEditingEntry] = useState<VendorLedgerEntry | null>(null)
  const [editAmount, setEditAmount] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [ledgerDay, setLedgerDay] = useState(() => new Date().toISOString().slice(0, 10))
  const [ledgerDayFilter, setLedgerDayFilter] = useState(false)

  const selectedProduct = products.find((p) => p.id === assignProductId)
  const variantOptions = selectedProduct?.product_variants?.filter((v) => v.stock >= 0) ?? []

  async function loadPendingDeliveries() {
    try {
      setPendingDeliveries(await fetchVendorPhysicalDeliveries())
    } catch (err) {
      setError(formatSupabaseError(err))
      setPendingDeliveries([])
    }
  }

  async function loadVendorsAndProducts() {
    setLoading(true)
    setError(null)
    try {
      const [vendorList, productList] = await Promise.all([
        fetchVendorsForAdmin(),
        fetchAdminProducts(),
      ])
      setVendors(vendorList)
      setProducts(productList.filter((p) => p.is_active))
      await loadPendingDeliveries()
      if (!vendorId && vendorList[0]) {
        setVendorId(vendorList[0].vendor_id)
      }
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setLoading(false)
    }
  }

  async function loadVendorData(id: string) {
    if (!id) return
    setError(null)
    try {
      const [stockLines, walletData] = await Promise.all([
        fetchVendorStock(id),
        fetchVendorWallet(id),
      ])
      setStock(stockLines)
      setWallet(walletData)
      setCreditLimit(
        walletData.account.credit_limit != null
          ? String(walletData.account.credit_limit)
          : ''
      )
    } catch (err) {
      setError(formatSupabaseError(err))
      setStock([])
      setWallet(null)
    }
  }

  useEffect(() => {
    loadVendorsAndProducts()
  }, [])

  useEffect(() => {
    if (vendorId) loadVendorData(vendorId)
  }, [vendorId])

  useEffect(() => {
    if (!selectedProduct) {
      setAssignVariantId('')
      return
    }
    if (productHasSizes(selectedProduct) && variantOptions.length > 0) {
      setAssignVariantId(variantOptions[0].id)
    } else {
      setAssignVariantId('')
    }
  }, [assignProductId, selectedProduct?.id])

  async function handleAssign(e: FormEvent) {
    e.preventDefault()
    if (!vendorId || !assignProductId) return
    const qty = Number(assignQty)
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Cantidad inválida.')
      return
    }

    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      await assignVendorStock({
        vendorId,
        productId: assignProductId,
        variantId: assignVariantId || null,
        quantity: qty,
        notes: assignNotes,
      })
      const mailError = await sendVendorInventoryEmail({
        kind: 'entrega',
        vendorId,
        productId: assignProductId,
        variantId: assignVariantId || null,
        quantity: qty,
        notes: assignNotes,
      })
      setSuccess(
        emailResultNote(mailError, 'Inventario asignado y deuda registrada en cartera. Resumen enviado al vendedor.')
      )
      setAssignQty('1')
      setAssignNotes('')
      await loadVendorData(vendorId)
      setVendors(await fetchVendorsForAdmin())
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handlePayment(e: FormEvent) {
    e.preventDefault()
    if (!vendorId) return
    const amount = parseOptionalCop(paymentAmount)
    if (amount == null) {
      setError(`El abono debe ser al menos ${formatPrice(MIN_COP)} (pesos enteros).`)
      return
    }

    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      await recordVendorPayment({
        vendorId,
        amount,
        notes: paymentNotes,
      })
      const mailError = await sendVendorStatementEmail({
        vendorId,
        paymentAmount: amount,
        paymentNotes,
      })
      setSuccess(emailResultNote(mailError, 'Abono registrado. Extracto enviado al vendedor.'))
      setPaymentAmount('')
      setPaymentNotes('')
      await loadVendorData(vendorId)
      setVendors(await fetchVendorsForAdmin())
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDeliver(deliveryId: string) {
    if (!confirm('¿Confirmas que entregaste físicamente este producto al vendedor?')) return
    setDeliveringId(deliveryId)
    setError(null)
    setSuccess(null)
    try {
      const delivery = pendingDeliveries.find((row) => row.id === deliveryId)
      await deliverVendorPhysicalStock(deliveryId)
      const mailError =
        delivery
          ? await sendVendorInventoryEmail({
              kind: 'entrega',
              vendorId: delivery.vendor_id,
              productId: delivery.product_id,
              variantId: delivery.variant_id,
              quantity: delivery.quantity,
              notes: delivery.notes ?? undefined,
            })
          : null
      setSuccess(
        emailResultNote(
          mailError,
          'Entrega registrada. El producto se cargó al inventario físico del vendedor.'
        )
      )
      await loadPendingDeliveries()
      if (vendorId) await loadVendorData(vendorId)
      setVendors(await fetchVendorsForAdmin())
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setDeliveringId(null)
    }
  }

  async function handleCustomCharge(e: FormEvent) {
    e.preventDefault()
    if (!vendorId) return
    const amount = parseOptionalCop(customAmount)
    if (amount == null) {
      setError(`El monto debe ser al menos ${formatPrice(MIN_COP)}.`)
      return
    }
    if (!customDescription.trim()) {
      setError('Indica el motivo del cargo (producto o concepto fuera de catálogo).')
      return
    }

    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      await assignVendorCustomCharge({
        vendorId,
        amount,
        description: customDescription.trim(),
      })
      setSuccess('Cargo registrado en la cartera del vendedor.')
      setCustomAmount('')
      setCustomDescription('')
      await loadVendorData(vendorId)
      setVendors(await fetchVendorsForAdmin())
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  function openEditEntry(entry: VendorLedgerEntry) {
    setEditingEntry(entry)
    setEditAmount(String(Math.abs(entry.amount)))
    setEditDescription(entry.description ?? '')
  }

  async function handleEditEntry(e: FormEvent) {
    e.preventDefault()
    if (!editingEntry || !vendorId) return

    const amount = parseOptionalCop(editAmount)
    if (amount == null) {
      setError(`El monto debe ser al menos ${formatPrice(MIN_COP)}.`)
      return
    }
    if (!editDescription.trim()) {
      setError('Indica la descripción del movimiento.')
      return
    }

    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      await updateVendorLedgerEntry({
        ledgerId: editingEntry.id,
        description: editDescription.trim(),
        amount: editingEntry.amount < 0 ? undefined : amount,
      })
      setSuccess('Movimiento actualizado.')
      setEditingEntry(null)
      await loadVendorData(vendorId)
      setVendors(await fetchVendorsForAdmin())
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCreditLimit(e: FormEvent) {
    e.preventDefault()
    if (!vendorId) return

    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      const limit = creditLimit.trim() ? parseOptionalCop(creditLimit) : null
      if (creditLimit.trim() && limit == null) {
        setError(`El límite de crédito debe ser al menos ${formatPrice(MIN_COP)}.`)
        setSubmitting(false)
        return
      }
      await updateVendorCreditLimit({
        vendorId,
        creditLimit: limit,
      })
      setSuccess('Límite de crédito actualizado.')
      await loadVendorData(vendorId)
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  const account = wallet?.account
  const selectedVendor = vendors.find((v) => v.vendor_id === vendorId)
  const ledgerEntries = wallet?.ledger ?? []
  const visibleLedger = ledgerDayFilter
    ? filterLedgerByDay(ledgerEntries, ledgerDay)
    : ledgerEntries

  function handlePrintInvoice() {
    if (!wallet || !selectedVendor) return
    setError(null)
    try {
      printVendorBalanceInvoice({
        vendorName:
          wallet.account.vendor_name ||
          selectedVendor.full_name ||
          selectedVendor.email,
        vendorEmail: wallet.account.vendor_email || selectedVendor.email,
        account: wallet.account,
        stock,
        ledger: ledgerEntries,
      })
    } catch (err) {
      setError(formatSupabaseError(err))
    }
  }

  return (
    <div>
      <div className="section-header">
        <h1>Vendedores</h1>
      </div>

      <p className="muted">
        Aprueba entregas físicas cuando un vendedor vende desde la tienda virtual, asigna inventario
        adicional, registra abonos y consulta cartera.
      </p>

      {pendingDeliveries.length > 0 && (
        <>
          <h2>Entregas físicas pendientes</h2>
          <p className="muted small">
            El vendedor ya vendió desde bodega/tienda virtual. Al marcar entregado, el producto pasa
            a su inventario físico y se registra en su cartera.
          </p>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Vendedor</th>
                  <th>Producto</th>
                  <th>Cant.</th>
                  <th>Cliente venta</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pendingDeliveries.map((d) => (
                  <tr key={d.id}>
                    <td>{new Date(d.created_at).toLocaleString('es-CO')}</td>
                    <td>{d.vendor_name}</td>
                    <td>
                      {d.product_name}
                      {(d.size_label || d.color_label) &&
                        ` · ${variantOptionLabel({
                          size_label: d.size_label,
                          color_label: d.color_label,
                        } as { size_label: string; color_label: string })}`}
                    </td>
                    <td>{d.quantity}</td>
                    <td>{d.customer_name || '—'}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={deliveringId === d.id}
                        onClick={() => handleDeliver(d.id)}
                      >
                        {deliveringId === d.id ? '…' : 'Marcar entregado'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {error && <p className="error-text admin-alert">{error}</p>}
      {success && <p className="success-text admin-alert">{success}</p>}
      {loading && <p className="muted">Cargando…</p>}

      {!loading && vendors.length === 0 && (
        <p className="muted">No hay vendedores. Créalos en Usuarios con rol Vendedor.</p>
      )}

      {vendors.length > 0 && (
        <>
          <label className="admin-vendor-picker">
            Vendedor
            <select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
              {vendors.map((v) => (
                <option key={v.vendor_id} value={v.vendor_id}>
                  {v.full_name || v.email} — {formatPrice(v.balance_owed)} pendiente
                </option>
              ))}
            </select>
          </label>

          {account && (
            <div className="admin-card admin-wallet-summary">
              <div>
                <p className="muted small">Vendedor</p>
                <strong>
                  {account.vendor_name ||
                    selectedVendor?.full_name ||
                    selectedVendor?.email ||
                    '—'}
                </strong>
                <p className="muted small">{account.vendor_email || selectedVendor?.email}</p>
              </div>
              <div>
                <p className="muted small">Saldo pendiente</p>
                <p className="admin-wallet-balance">{formatPrice(account.balance_owed)}</p>
              </div>
              <div>
                <p className="muted small">Estado</p>
                <span className="tag tag-info">{walletStatusLabel(account)}</span>
              </div>
              {account.credit_limit != null && (
                <div>
                  <p className="muted small">Límite crédito</p>
                  <strong>{formatPrice(account.credit_limit)}</strong>
                </div>
              )}
              <div>
                <button type="button" className="btn btn-ghost" onClick={handlePrintInvoice}>
                  Generar factura / estado de cuenta
                </button>
              </div>
            </div>
          )}

          <div className="admin-vendor-panels">
            <form className="form admin-form admin-card" onSubmit={handleAssign}>
              <h2>Asignar inventario</h2>
              <p className="muted small">
                Suma unidades al vendedor y registra deuda al precio vendedor del producto.
              </p>

              <label>
                Producto
                <select
                  required
                  value={assignProductId}
                  onChange={(e) => setAssignProductId(e.target.value)}
                >
                  <option value="">Seleccionar…</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              {selectedProduct && productHasSizes(selectedProduct) && (
                <label>
                  Talla / color
                  <select
                    value={assignVariantId}
                    onChange={(e) => setAssignVariantId(e.target.value)}
                  >
                    {(selectedProduct.product_variants ?? []).map((v) => (
                      <option key={v.id} value={v.id}>
                        {variantOptionLabel(v)}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label>
                Cantidad
                <input
                  type="number"
                  min={1}
                  required
                  value={assignQty}
                  onChange={(e) => setAssignQty(e.target.value)}
                />
              </label>

              <label>
                Notas
                <input
                  value={assignNotes}
                  onChange={(e) => setAssignNotes(e.target.value)}
                  placeholder="Ej. Entrega semana 24"
                />
              </label>

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                Asignar al vendedor
              </button>
            </form>

            <form className="form admin-form admin-card" onSubmit={handleCustomCharge}>
              <h2>Cargo fuera de catálogo</h2>
              <p className="muted small">
                Para productos que no están en el catálogo: registra el monto y el motivo. El
                vendedor lo verá en su cartera para realizar abonos.
              </p>
              <label>
                Monto (COP)
                <input
                  type="number"
                  min={MIN_COP}
                  step={1}
                  required
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                />
              </label>
              <label>
                Motivo / descripción
                <textarea
                  required
                  rows={3}
                  value={customDescription}
                  onChange={(e) => setCustomDescription(e.target.value)}
                  placeholder="Ej. Set pijamas proveedor externo — lote marzo"
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                Registrar cargo
              </button>
            </form>

            <form className="form admin-form admin-card" onSubmit={handlePayment}>
              <h2>Registrar abono</h2>
              <label>
                Monto (COP)
                <input
                  type="number"
                  min={MIN_COP}
                  step={1}
                  required
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                />
              </label>
              <label>
                Notas
                <input
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder="Ej. Consignación 8/jun"
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                Registrar abono
              </button>
            </form>

            <form className="form admin-form admin-card" onSubmit={handleCreditLimit}>
              <h2>Límite de crédito</h2>
              <label>
                Tope (COP, vacío = sin límite)
                <input
                  type="number"
                  min={MIN_COP}
                  step={1}
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                />
              </label>
              <IconButton
                type="submit"
                icon="save"
                variant="ghost"
                label={submitting ? 'Guardando…' : 'Guardar límite'}
                busy={submitting}
                disabled={submitting}
              />
            </form>
          </div>

          <h2>Inventario asignado</h2>
          {stock.length === 0 ? (
            <p className="muted">Este vendedor no tiene stock asignado.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Variante</th>
                    <th>Cantidad</th>
                    <th>Costo unit.</th>
                  </tr>
                </thead>
                <tbody>
                  {stock.map((line) => (
                    <tr key={line.id}>
                      <td>{line.product_name}</td>
                      <td>{stockLabel(line)}</td>
                      <td>{line.quantity}</td>
                      <td>{formatPrice(line.unit_cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h2>Historial de cartera</h2>
          <div className="form-row admin-ledger-day-filter">
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={ledgerDayFilter}
                onChange={(e) => setLedgerDayFilter(e.target.checked)}
              />
              Solo movimientos del día
            </label>
            <label>
              Día
              <input
                type="date"
                value={ledgerDay}
                onChange={(e) => setLedgerDay(e.target.value)}
                disabled={!ledgerDayFilter}
              />
            </label>
          </div>
          {!wallet || visibleLedger.length === 0 ? (
            <p className="muted">
              {ledgerDayFilter
                ? 'Sin movimientos en ese día para este vendedor.'
                : 'Sin movimientos.'}
            </p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Tipo</th>
                    <th>Descripción</th>
                    <th>Monto</th>
                    <th>Saldo</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLedger.map((entry) => (
                    <tr key={entry.id}>
                      <td>{new Date(entry.created_at).toLocaleString('es-CO')}</td>
                      <td>{ledgerTypeLabel(entry.entry_type)}</td>
                      <td>{entry.description ?? '—'}</td>
                      <td>
                        {entry.amount < 0 ? '−' : '+'}
                        {formatPrice(Math.abs(entry.amount))}
                      </td>
                      <td>{formatPrice(entry.balance_after)}</td>
                      <td className="admin-card-actions">
                        <IconButton
                          icon="edit"
                          label="Editar movimiento"
                          onClick={() => openEditEntry(entry)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {editingEntry && (
            <form className="form admin-form admin-card" onSubmit={handleEditEntry}>
              <h2>Editar movimiento</h2>
              <p className="muted small">
                Tipo: {ledgerTypeLabel(editingEntry.entry_type)} ·{' '}
                {new Date(editingEntry.created_at).toLocaleString('es-CO')}
              </p>
              <label>
                Monto (COP)
                <input
                  type="number"
                  min={MIN_COP}
                  step={1}
                  required
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  disabled={editingEntry.amount < 0}
                />
              </label>
              {editingEntry.amount < 0 && (
                <p className="muted small">Los abonos solo se pueden corregir en la descripción.</p>
              )}
              <label>
                Descripción
                <textarea
                  required
                  rows={3}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                />
              </label>
              <div className="form-actions">
                <IconButton
                  type="submit"
                  icon="save"
                  variant="primary"
                  label={submitting ? 'Guardando…' : 'Guardar cambios'}
                  busy={submitting}
                  disabled={submitting}
                />
                <IconButton
                  icon="cancel"
                  label="Cancelar"
                  onClick={() => setEditingEntry(null)}
                />
              </div>
            </form>
          )}
        </>
      )}
    </div>
  )
}
