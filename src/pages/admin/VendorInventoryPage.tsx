import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { formatPrice } from '@/lib/format'
import { variantOptionLabel } from '@/lib/variants'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  createVendorApartado,
  fetchVendorStock,
  type VendorStockLine,
} from '@/lib/vendorSales'
import { fetchVendorWallet, walletStatusLabel } from '@/lib/vendorWallet'

const emptyApartado = {
  customerName: '',
  customerPhone: '',
  notes: '',
  quantity: '1',
}

function stockLabel(line: VendorStockLine): string {
  if (line.size_label || line.color_label) {
    return variantOptionLabel({
      size_label: line.size_label,
      color_label: line.color_label,
    } as { size_label: string; color_label: string })
  }
  return 'Único'
}

export function VendorInventoryPage() {
  const [stock, setStock] = useState<VendorStockLine[]>([])
  const [balanceOwed, setBalanceOwed] = useState(0)
  const [walletStatus, setWalletStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [apartadoLineId, setApartadoLineId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyApartado)
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)

  const apartadoLine = stock.find((s) => s.id === apartadoLineId) ?? null

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const [stockLines, wallet] = await Promise.all([
        fetchVendorStock(),
        fetchVendorWallet(),
      ])
      setStock(stockLines)
      setBalanceOwed(wallet.account.balance_owed)
      setWalletStatus(walletStatusLabel(wallet.account))
    } catch (err) {
      setError(formatSupabaseError(err))
      setStock([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  function openApartado(line: VendorStockLine) {
    setApartadoLineId(line.id)
    setForm({ ...emptyApartado, quantity: '1' })
    setSuccess(null)
  }

  function closeApartado() {
    setApartadoLineId(null)
    setForm(emptyApartado)
  }

  async function handleApartado(e: FormEvent) {
    e.preventDefault()
    if (!apartadoLine) return

    const qty = Number(form.quantity)
    if (!Number.isFinite(qty) || qty <= 0 || qty > apartadoLine.quantity) {
      setError(`Cantidad inválida. Máximo disponible: ${apartadoLine.quantity}.`)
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
          },
        ],
        {
          name: form.customerName,
          phone: form.customerPhone,
          notes: form.notes,
        }
      )
      setSuccess('Apartado creado desde tu inventario asignado.')
      closeApartado()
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
        <h1>Mi inventario</h1>
        <Link to="/admin/mi-cartera" className="btn btn-ghost">
          Ver cartera
        </Link>
      </div>

      <p className="muted">
        Solo ves las unidades que el administrador te asignó. Las ventas (apartados) descuentan
        de este inventario, no de la tienda online.
      </p>

      {!loading && (
        <p className="tag tag-info admin-inline-tag">
          Cartera: {formatPrice(balanceOwed)} · {walletStatus}
        </p>
      )}

      {error && <p className="error-text admin-alert">{error}</p>}
      {success && <p className="success-text admin-alert">{success}</p>}
      {loading && <p className="muted">Cargando inventario…</p>}

      {!loading && stock.length === 0 && (
        <p className="muted">
          Aún no tienes productos asignados. El administrador debe entregarte inventario desde
          el panel de vendedores.
        </p>
      )}

      <div className="admin-product-grid">
        {stock.map((line) => (
          <article key={line.id} className="admin-card">
            {line.image_url && (
              <img src={line.image_url} alt="" className="admin-product-thumb" loading="lazy" />
            )}
            <h3>{line.product_name}</h3>
            <p className="muted small">
              {stockLabel(line)} · {line.quantity} uds.
            </p>
            <p>
              <span className="muted small">Costo asignado: </span>
              {formatPrice(line.unit_cost)}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openApartado(line)}
            >
              Apartar venta
            </button>
          </article>
        ))}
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
              {stockLabel(apartadoLine)} · Disponible: {apartadoLine.quantity} uds.
            </p>

            <label>
              Cantidad
              <input
                type="number"
                min={1}
                max={apartadoLine.quantity}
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
              <button type="submit" className="btn btn-primary" disabled={submitting}>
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
