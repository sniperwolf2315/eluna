import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  VendorApartadoForm,
  VendorPriceBlock,
  vendorLineKey,
  vendorStockLabel,
} from '@/components/VendorApartadoForm'
import {
  createVendorApartado,
  fetchVendorCatalogInventory,
  type VendorCatalogLine,
} from '@/lib/vendorSales'

const emptyApartado = {
  customerName: '',
  customerPhone: '',
  notes: '',
  quantity: '1',
}

export function VendorCatalogPage() {
  const [catalog, setCatalog] = useState<VendorCatalogLine[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [apartadoLineKey, setApartadoLineKey] = useState<string | null>(null)
  const [form, setForm] = useState(emptyApartado)
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)

  const apartadoLine = catalog.find((s) => vendorLineKey(s) === apartadoLineKey) ?? null

  const lines = useMemo(
    () => catalog.filter((line) => line.catalog_access !== false),
    [catalog]
  )

  async function load() {
    setLoading(true)
    setError(null)
    try {
      setCatalog(await fetchVendorCatalogInventory())
    } catch (err) {
      setError(formatSupabaseError(err))
      setCatalog([])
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
    const maxQty = apartadoLine.store_quantity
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
            stockSource: 'store',
          },
        ],
        {
          name: form.customerName,
          phone: form.customerPhone,
          notes: form.notes,
        }
      )
      setSuccess('Apartado registrado. El administrador te entregará el producto.')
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
        <h1>Catálogo</h1>
        <Link to="/admin/inventario" className="btn btn-ghost">
          Ir a inventario
        </Link>
      </div>
      <p className="muted">
        Productos de la bodega que te asignaron. El precio sugerido es el de venta al cliente.
      </p>

      {error && <p className="error-text admin-alert">{error}</p>}
      {success && <p className="success-text admin-alert">{success}</p>}
      {loading && <p className="muted">Cargando catálogo…</p>}

      {!loading && lines.length === 0 && (
        <p className="muted">
          {catalog.some((line) => line.catalog_access === false)
            ? 'No tienes una bodega asignada. Pídele al administrador que te marque una.'
            : 'No hay catálogo para tu usuario. Pide que te asignen una bodega.'}
        </p>
      )}

      <div className="admin-product-grid">
        {lines.map((line) => (
          <article key={vendorLineKey(line)} className="admin-card">
            {line.image_url && (
              <img src={line.image_url} alt="" className="admin-product-thumb" loading="lazy" />
            )}
            <h3>{line.product_name}</h3>
            <p className="muted small">{vendorStockLabel(line)}</p>
            <p className={line.store_quantity > 0 ? 'text-ok' : 'muted small'}>
              {line.store_quantity} disponibles
            </p>
            <VendorPriceBlock mode="catalog" line={line} />
            <button
              type="button"
              className="btn btn-primary"
              disabled={line.store_quantity <= 0}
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
          stockSource="store"
          form={form}
          maxQty={apartadoLine.store_quantity}
          submitting={submitting}
          onChange={setForm}
          onSubmit={handleApartado}
          onClose={() => setApartadoLineKey(null)}
        />
      )}
    </div>
  )
}
