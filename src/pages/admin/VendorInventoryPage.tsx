import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { formatPrice } from '@/lib/format'
import { variantOptionLabel } from '@/lib/variants'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  VendorApartadoForm,
  VendorPriceBlock,
  vendorLineKey,
  vendorStockLabel,
} from '@/components/VendorApartadoForm'
import {
  createVendorApartado,
  deliveryStatusLabel,
  fetchVendorCatalogInventory,
  fetchVendorPhysicalDeliveries,
  type VendorCatalogLine,
  type VendorPhysicalDelivery,
} from '@/lib/vendorSales'
import { fetchVendorWallet, walletStatusLabel } from '@/lib/vendorWallet'

const emptyApartado = {
  customerName: '',
  customerPhone: '',
  notes: '',
  quantity: '1',
}

export function VendorInventoryPage() {
  const [catalog, setCatalog] = useState<VendorCatalogLine[]>([])
  const [pendingDeliveries, setPendingDeliveries] = useState<VendorPhysicalDelivery[]>([])
  const [balanceOwed, setBalanceOwed] = useState(0)
  const [walletStatus, setWalletStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [apartadoLineKey, setApartadoLineKey] = useState<string | null>(null)
  const [form, setForm] = useState(emptyApartado)
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)

  const lines = useMemo(
    () => catalog.filter((line) => line.vendor_quantity > 0 || line.pending_delivery_quantity > 0),
    [catalog]
  )
  const apartadoLine = lines.find((s) => vendorLineKey(s) === apartadoLineKey) ?? null

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const [rows, wallet, deliveries] = await Promise.all([
        fetchVendorCatalogInventory(),
        fetchVendorWallet(),
        fetchVendorPhysicalDeliveries(),
      ])
      setCatalog(rows)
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
    void load()
  }, [])

  async function handleApartado(e: FormEvent) {
    e.preventDefault()
    if (!apartadoLine) return
    const qty = Number(form.quantity)
    const maxQty = apartadoLine.vendor_quantity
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
            stockSource: 'vendor',
          },
        ],
        {
          name: form.customerName,
          phone: form.customerPhone,
          notes: form.notes,
        }
      )
      setSuccess('Apartado registrado. Se descontó de tu inventario.')
      setApartadoLineKey(null)
      setForm(emptyApartado)
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <div className="section-header">
        <h1>Inventario</h1>
        <Link to="/admin/catalogo" className="btn btn-ghost">
          Ir a catálogo
        </Link>
      </div>
      <p className="muted">
        Productos que ya tienes en mano. El valor de compra es el de cada unidad; el precio sugerido
        es el de venta al cliente.
      </p>

      {!loading && (
        <p className="tag tag-info admin-inline-tag">
          Cartera: {formatPrice(balanceOwed)} · {walletStatus}
        </p>
      )}

      {pendingDeliveries.length > 0 && (
        <div className="admin-card" style={{ marginBottom: '1rem' }}>
          <h2>Por entregarte</h2>
          <ul className="accounting-breakdown">
            {pendingDeliveries.map((d) => (
              <li key={d.id}>
                <span>
                  {d.product_name}
                  {(d.size_label || d.color_label) &&
                    ` · ${variantOptionLabel({
                      size_label: d.size_label,
                      color_label: d.color_label,
                    } as { size_label: string; color_label: string })}`}{' '}
                  × {d.quantity}
                  {d.customer_name ? ` (${d.customer_name})` : ''}
                </span>
                <strong>{deliveryStatusLabel(d.status)}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && <p className="error-text admin-alert">{error}</p>}
      {success && <p className="success-text admin-alert">{success}</p>}
      {loading && <p className="muted">Cargando inventario…</p>}

      {!loading && lines.length === 0 && (
        <p className="muted">Aún no tienes unidades en inventario.</p>
      )}

      <div className="admin-product-grid">
        {lines.map((line) => (
          <article key={vendorLineKey(line)} className="admin-card">
            {line.image_url && (
              <img src={line.image_url} alt="" className="admin-product-thumb" loading="lazy" />
            )}
            <h3>{line.product_name}</h3>
            <p className="muted small">{vendorStockLabel(line)}</p>
            <ul className="accounting-breakdown vendor-stock-breakdown">
              <li>
                <span>En mano</span>
                <strong className={line.vendor_quantity > 0 ? 'text-ok' : ''}>
                  {line.vendor_quantity} uds.
                </strong>
              </li>
              {line.pending_delivery_quantity > 0 && (
                <li>
                  <span>Por entregarte</span>
                  <strong className="tag-warn">{line.pending_delivery_quantity} uds.</strong>
                </li>
              )}
            </ul>
            <VendorPriceBlock line={line} />
            <button
              type="button"
              className="btn btn-primary"
              disabled={line.vendor_quantity <= 0}
              onClick={() => {
                setApartadoLineKey(vendorLineKey(line))
                setForm(emptyApartado)
                setSuccess(null)
              }}
            >
              Apartar
            </button>
          </article>
        ))}
      </div>

      {apartadoLine && (
        <VendorApartadoForm
          line={apartadoLine}
          stockSource="vendor"
          form={form}
          maxQty={apartadoLine.vendor_quantity}
          submitting={submitting}
          onChange={setForm}
          onSubmit={handleApartado}
          onClose={() => setApartadoLineKey(null)}
        />
      )}
    </div>
  )
}
