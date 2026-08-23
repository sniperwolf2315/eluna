import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { formatPrice } from '@/lib/format'
import { variantOptionLabel } from '@/lib/variants'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  createVendorApartado,
  deliveryStatusLabel,
  fetchVendorCatalogInventory,
  fetchVendorPhysicalDeliveries,
  type VendorCatalogLine,
  type VendorPhysicalDelivery,
  type VendorStockSource,
} from '@/lib/vendorSales'
import { fetchVendorWallet, walletStatusLabel } from '@/lib/vendorWallet'

type InventoryFilter = 'all' | 'store' | 'vendor'

const emptyApartado = {
  customerName: '',
  customerPhone: '',
  notes: '',
  quantity: '1',
  stockSource: 'store' as VendorStockSource,
}

function lineKey(line: VendorCatalogLine): string {
  return `${line.product_id}:${line.variant_id ?? 'base'}`
}

function stockLabel(line: VendorCatalogLine): string {
  if (line.size_label || line.color_label) {
    return variantOptionLabel({
      size_label: line.size_label,
      color_label: line.color_label,
    } as { size_label: string; color_label: string })
  }
  return 'Único'
}

function maxForSource(line: VendorCatalogLine, source: VendorStockSource): number {
  return source === 'store' ? line.store_quantity : line.vendor_quantity
}

export function VendorInventoryPage() {
  const [catalog, setCatalog] = useState<VendorCatalogLine[]>([])
  const [pendingDeliveries, setPendingDeliveries] = useState<VendorPhysicalDelivery[]>([])
  const [filter, setFilter] = useState<InventoryFilter>('all')
  const [balanceOwed, setBalanceOwed] = useState(0)
  const [walletStatus, setWalletStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [apartadoLineKey, setApartadoLineKey] = useState<string | null>(null)
  const [form, setForm] = useState(emptyApartado)
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)

  const apartadoLine = catalog.find((s) => lineKey(s) === apartadoLineKey) ?? null

  const filteredCatalog = useMemo(() => {
    if (filter === 'store') {
      return catalog.filter((line) => line.store_quantity > 0)
    }
    if (filter === 'vendor') {
      return catalog.filter((line) => line.vendor_quantity > 0)
    }
    return catalog
  }, [catalog, filter])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const [lines, wallet, deliveries] = await Promise.all([
        fetchVendorCatalogInventory(),
        fetchVendorWallet(),
        fetchVendorPhysicalDeliveries(),
      ])
      setCatalog(lines)
      setPendingDeliveries(deliveries)
      setBalanceOwed(wallet.account.balance_owed)
      setWalletStatus(walletStatusLabel(wallet.account))
    } catch (err) {
      setError(formatSupabaseError(err))
      setCatalog([])
      setPendingDeliveries([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  function openApartado(line: VendorCatalogLine) {
    const defaultSource: VendorStockSource =
      line.vendor_quantity > 0 ? 'vendor' : 'store'
    setApartadoLineKey(lineKey(line))
    setForm({
      ...emptyApartado,
      quantity: '1',
      stockSource: defaultSource,
    })
    setSuccess(null)
  }

  function closeApartado() {
    setApartadoLineKey(null)
    setForm(emptyApartado)
  }

  async function handleApartado(e: FormEvent) {
    e.preventDefault()
    if (!apartadoLine) return

    const qty = Number(form.quantity)
    const maxQty = maxForSource(apartadoLine, form.stockSource)
    if (!Number.isFinite(qty) || qty <= 0 || qty > maxQty) {
      setError(`Cantidad inválida. Máximo disponible: ${maxQty}.`)
      return
    }

    setSubmitting(true)
    setError(null)
    setSuccess(null)

    try {
      await createVendorApartado(
        [
          {
            productId: apartadoLine.product_id,
            variantId: apartadoLine.variant_id,
            sizeLabel: apartadoLine.size_label || null,
            colorLabel: apartadoLine.color_label || null,
            productName: apartadoLine.product_name,
            quantity: qty,
            stockSource: form.stockSource,
          },
        ],
        {
          name: form.customerName,
          phone: form.customerPhone,
          notes: form.notes,
        }
      )
      setSuccess(
        form.stockSource === 'store'
          ? 'Apartado registrado. Se descontó de la tienda virtual y quedó pendiente la entrega física por parte del administrador.'
          : 'Apartado registrado. Stock descontado de tu inventario físico.'
      )
      closeApartado()
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  const apartadoMax = apartadoLine ? maxForSource(apartadoLine, form.stockSource) : 0

  return (
    <div>
      <div className="section-header">
        <h1>Mi inventario</h1>
        <Link to="/admin/mi-cartera" className="btn btn-ghost">
          Ver cartera
        </Link>
      </div>

      <p className="muted">
        La tienda virtual es la referencia de existencias. Si vendes desde bodega, el stock online
        se descuenta y el administrador debe entregarte el producto físicamente. Si ya lo tienes en
        mano, descontamos de tu inventario físico.
      </p>

      {!loading && (
        <p className="tag tag-info admin-inline-tag">
          Cartera: {formatPrice(balanceOwed)} · {walletStatus}
        </p>
      )}

      {pendingDeliveries.length > 0 && (
        <div className="admin-card" style={{ marginBottom: '1rem' }}>
          <h2>Entregas físicas pendientes</h2>
          <p className="muted small">
            Productos que vendiste desde la tienda virtual y aún debe entregarte el administrador.
          </p>
          <ul className="accounting-breakdown">
            {pendingDeliveries.map((d) => (
              <li key={d.id}>
                <span>
                  {d.product_name}
                  {(d.size_label || d.color_label) &&
                    ` · ${variantOptionLabel({ size_label: d.size_label, color_label: d.color_label } as { size_label: string; color_label: string })}`}
                  {' '}
                  × {d.quantity}
                  {d.customer_name ? ` (${d.customer_name})` : ''}
                </span>
                <strong>{deliveryStatusLabel(d.status)}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="admin-tabs">
        {(
          [
            ['all', 'Todo'],
            ['store', 'Tienda virtual (referencia)'],
            ['vendor', 'Mi inventario físico'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`btn btn-ghost ${filter === id ? 'admin-tab-active' : ''}`}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="error-text admin-alert">{error}</p>}
      {success && <p className="success-text admin-alert">{success}</p>}
      {loading && <p className="muted">Cargando inventario…</p>}

      {!loading && filteredCatalog.length === 0 && (
        <p className="muted">
          {filter === 'vendor'
            ? 'Aún no tienes productos físicos en mano. El administrador te los entregará cuando apruebe las solicitudes desde bodega.'
            : filter === 'store'
              ? 'No hay catálogo habilitado para ti, o no hay stock disponible.'
              : 'No hay productos con stock en el catálogo habilitado ni en tu inventario físico.'}
        </p>
      )}

      <div className="admin-product-grid">
        {filteredCatalog.map((line) => {
          const canSell = line.store_quantity > 0 || line.vendor_quantity > 0
          return (
            <article key={lineKey(line)} className="admin-card">
              {line.image_url && (
                <img src={line.image_url} alt="" className="admin-product-thumb" loading="lazy" />
              )}
              <h3>{line.product_name}</h3>
              <p className="muted small">{stockLabel(line)}</p>
              <ul className="accounting-breakdown vendor-stock-breakdown">
                <li>
                  <span>Tienda virtual (referencia)</span>
                  <strong className={line.store_quantity > 0 ? 'text-ok' : ''}>
                    {line.store_quantity} uds.
                  </strong>
                </li>
                <li>
                  <span>Mi inventario físico</span>
                  <strong className={line.vendor_quantity > 0 ? 'text-ok' : ''}>
                    {line.vendor_quantity} uds.
                  </strong>
                </li>
                {line.pending_delivery_quantity > 0 && (
                  <li>
                    <span>Por entregarme</span>
                    <strong className="tag-warn">{line.pending_delivery_quantity} uds.</strong>
                  </li>
                )}
              </ul>
              <p>
                <span className="muted small">Precio vendedor: </span>
                {formatPrice(line.unit_cost)}
              </p>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canSell}
                onClick={() => openApartado(line)}
              >
                Apartar venta
              </button>
            </article>
          )
        })}
      </div>

      {apartadoLine && (
        <div className="modal-backdrop" role="presentation" onClick={closeApartado}>
          <form
            className="modal-card form admin-form"
            onSubmit={handleApartado}
            onClick={(e) => e.stopPropagation()}
          >
            <h2>Apartar — {apartadoLine.product_name}</h2>
            <p className="muted small">
              {stockLabel(apartadoLine)} · Tienda: {apartadoLine.store_quantity} uds. · Físico:{' '}
              {apartadoLine.vendor_quantity} uds.
            </p>

            <fieldset className="vendor-stock-source-fieldset">
              <legend>¿De dónde sale el producto?</legend>
              <label className="radio-inline">
                <input
                  type="radio"
                  name="stockSource"
                  value="store"
                  checked={form.stockSource === 'store'}
                  disabled={apartadoLine.store_quantity <= 0}
                  onChange={() => setForm((f) => ({ ...f, stockSource: 'store', quantity: '1' }))}
                />
                Desde bodega / tienda virtual ({apartadoLine.store_quantity} uds.) — el admin debe
                entregártelo físicamente
              </label>
              <label className="radio-inline">
                <input
                  type="radio"
                  name="stockSource"
                  value="vendor"
                  checked={form.stockSource === 'vendor'}
                  disabled={apartadoLine.vendor_quantity <= 0}
                  onChange={() => setForm((f) => ({ ...f, stockSource: 'vendor', quantity: '1' }))}
                />
                Ya lo tengo en mano ({apartadoLine.vendor_quantity} uds.)
              </label>
            </fieldset>

            <label>
              Cantidad
              <input
                type="number"
                min={1}
                max={apartadoMax}
                required
                value={form.quantity}
                onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
              />
            </label>

            <label>
              Cliente (opcional)
              <input
                value={form.customerName}
                onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
              />
            </label>

            <label>
              Teléfono (opcional)
              <input
                value={form.customerPhone}
                onChange={(e) => setForm((f) => ({ ...f, customerPhone: e.target.value }))}
              />
            </label>

            <label>
              Notas
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </label>

            <div className="form-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting || apartadoMax <= 0}
              >
                {submitting ? 'Apartando…' : 'Crear apartado'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={closeApartado}>
                Cancelar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
