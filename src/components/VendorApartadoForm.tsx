import type { FormEvent } from 'react'
import { formatPrice } from '@/lib/format'
import { variantOptionLabel } from '@/lib/variants'
import {
  type VendorCatalogLine,
  type VendorStockSource,
} from '@/lib/vendorSales'

export function vendorLineKey(line: VendorCatalogLine): string {
  return `${line.product_id}:${line.variant_id ?? 'base'}`
}

export function vendorStockLabel(line: VendorCatalogLine): string {
  if (line.size_label || line.color_label) {
    return variantOptionLabel({
      size_label: line.size_label,
      color_label: line.color_label,
    } as { size_label: string; color_label: string })
  }
  return 'Único'
}

export function vendorSuggestedPrice(line: VendorCatalogLine): number {
  return Number(line.suggested_price ?? line.unit_cost ?? 0)
}

type ApartadoForm = {
  customerName: string
  customerPhone: string
  notes: string
  quantity: string
}

export function VendorApartadoForm({
  line,
  stockSource,
  form,
  maxQty,
  submitting,
  onChange,
  onSubmit,
  onClose,
}: {
  line: VendorCatalogLine
  stockSource: VendorStockSource
  form: ApartadoForm
  maxQty: number
  submitting: boolean
  onChange: (next: ApartadoForm) => void
  onSubmit: (e: FormEvent) => void
  onClose: () => void
}) {
  const fromCatalog = stockSource === 'store'
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-card form admin-form"
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Apartar — {line.product_name}</h2>
        <p className="muted small">
          {vendorStockLabel(line)}
          {fromCatalog
            ? ` · Disponibles: ${line.store_quantity} uds.`
            : ` · En mano: ${line.vendor_quantity} uds.`}
        </p>

        <label>
          Cantidad
          <input
            type="number"
            min={1}
            max={maxQty}
            required
            value={form.quantity}
            onChange={(e) => onChange({ ...form, quantity: e.target.value })}
          />
        </label>

        <label>
          Cliente (opcional)
          <input
            value={form.customerName}
            onChange={(e) => onChange({ ...form, customerName: e.target.value })}
          />
        </label>

        <label>
          Teléfono (opcional)
          <input
            value={form.customerPhone}
            onChange={(e) => onChange({ ...form, customerPhone: e.target.value })}
          />
        </label>

        <label>
          Notas
          <textarea
            rows={2}
            value={form.notes}
            onChange={(e) => onChange({ ...form, notes: e.target.value })}
          />
        </label>

        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={submitting || maxQty <= 0}>
            {submitting ? 'Apartando…' : 'Crear apartado'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
        </div>
      </form>
    </div>
  )
}

export function VendorPriceBlock({
  mode,
  line,
}: {
  mode: 'catalog' | 'inventory'
  line: VendorCatalogLine
}) {
  if (mode === 'catalog') {
    const suggested = vendorSuggestedPrice(line)
    const offer =
      line.sale_price != null && line.sale_price > 0 && line.sale_price < suggested
        ? line.sale_price
        : null
    return (
      <p>
        <span className="muted small">Precio sugerido: </span>
        {offer ? (
          <>
            <s className="muted">{formatPrice(suggested)}</s> {formatPrice(offer)}
          </>
        ) : (
          formatPrice(suggested)
        )}
      </p>
    )
  }

  return (
    <p>
      <span className="muted small">Valor de compra: </span>
      {formatPrice(line.unit_cost)}
    </p>
  )
}
