import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { variantOptionLabel } from '@/lib/variants'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  fetchInventoryMovements,
  fetchInventoryOverview,
  movementSummary,
  transferInventory,
  type InventoryLocation,
  type InventoryMovement,
  type InventoryOverviewLine,
} from '@/lib/inventoryControl'

type Tab = 'overview' | 'transfer' | 'history'

function lineKey(line: InventoryOverviewLine): string {
  return `${line.product_id}:${line.variant_id ?? 'base'}`
}

function variantLabel(line: InventoryOverviewLine): string {
  if (line.size_label || line.color_label) {
    return variantOptionLabel({
      size_label: line.size_label,
      color_label: line.color_label,
    } as { size_label: string; color_label: string })
  }
  return 'Único'
}

function lineOptionLabel(line: InventoryOverviewLine): string {
  const variant = variantLabel(line)
  return variant === 'Único'
    ? `${line.product_name} (tienda: ${line.store_quantity})`
    : `${line.product_name} · ${variant} (tienda: ${line.store_quantity})`
}

export function AdminInventoryControlPage() {
  const [tab, setTab] = useState<Tab>('overview')
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof fetchInventoryOverview>> | null>(
    null
  )
  const [movements, setMovements] = useState<InventoryMovement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [search, setSearch] = useState('')

  const [selectedLineKey, setSelectedLineKey] = useState('')
  const [fromLocation, setFromLocation] = useState<InventoryLocation>('store')
  const [fromVendorId, setFromVendorId] = useState('')
  const [toLocation, setToLocation] = useState<InventoryLocation>('vendor')
  const [toVendorId, setToVendorId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [notes, setNotes] = useState('')

  const selectedLine = overview?.lines.find((l) => lineKey(l) === selectedLineKey) ?? null

  const filteredLines = useMemo(() => {
    if (!overview) return []
    const q = search.trim().toLowerCase()
    if (!q) return overview.lines
    return overview.lines.filter(
      (l) =>
        l.product_name.toLowerCase().includes(q) ||
        l.size_label.toLowerCase().includes(q) ||
        l.color_label.toLowerCase().includes(q)
    )
  }, [overview, search])

  const maxTransferQty = useMemo(() => {
    if (!selectedLine) return 0
    if (fromLocation === 'store') return selectedLine.store_quantity
    const vs = selectedLine.vendor_stocks.find((v) => v.vendor_id === fromVendorId)
    return vs?.quantity ?? 0
  }, [selectedLine, fromLocation, fromVendorId])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const [ov, mov] = await Promise.all([
        fetchInventoryOverview(),
        fetchInventoryMovements(100),
      ])
      setOverview(ov)
      setMovements(mov)
      if (!selectedLineKey && ov.lines[0]) {
        setSelectedLineKey(lineKey(ov.lines[0]))
      }
      if (!toVendorId && ov.vendors[0]) {
        setToVendorId(ov.vendors[0].vendor_id)
      }
    } catch (err) {
      setError(formatSupabaseError(err))
      setOverview(null)
      setMovements([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  async function handleTransfer(e: FormEvent) {
    e.preventDefault()
    if (!selectedLine) return

    const qty = Number(quantity)
    if (!Number.isFinite(qty) || qty <= 0 || qty > maxTransferQty) {
      setError(`Cantidad inválida. Máximo en origen: ${maxTransferQty}.`)
      return
    }

    if (fromLocation === 'vendor' && !fromVendorId) {
      setError('Selecciona el vendedor de origen.')
      return
    }
    if (toLocation === 'vendor' && !toVendorId) {
      setError('Selecciona el vendedor de destino.')
      return
    }

    setSubmitting(true)
    setError(null)
    setSuccess(null)

    try {
      await transferInventory({
        productId: selectedLine.product_id,
        variantId: selectedLine.variant_id,
        quantity: qty,
        fromLocation,
        fromVendorId: fromLocation === 'vendor' ? fromVendorId : null,
        toLocation,
        toVendorId: toLocation === 'vendor' ? toVendorId : null,
        notes,
      })
      setSuccess('Movimiento registrado correctamente.')
      setQuantity('1')
      setNotes('')
      await load()
      setTab('history')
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
      </div>
      <p className="muted">
        Control unificado de la tienda virtual y el inventario físico de cada vendedor. Los
        movimientos quedan registrados y son visibles para ti y para los vendedores afectados.
      </p>

      <div className="admin-tabs">
        {(
          [
            ['overview', 'Vista general'],
            ['transfer', 'Mover inventario'],
            ['history', 'Historial'],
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
      {success && <p className="success-text admin-alert">{success}</p>}
      {loading && <p className="muted">Cargando…</p>}

      {tab === 'overview' && !loading && overview && (
        <>
          <label className="admin-filter-search">
            Buscar producto
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nombre, talla o color"
            />
          </label>

          {filteredLines.length === 0 ? (
            <p className="muted">No hay inventario registrado.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Variante</th>
                    <th>Tienda virtual</th>
                    <th>Vendedores</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLines.map((line) => (
                    <tr key={lineKey(line)}>
                      <td>{line.product_name}</td>
                      <td>{variantLabel(line)}</td>
                      <td>{line.store_quantity}</td>
                      <td>
                        {line.vendor_stocks.length === 0 ? (
                          <span className="muted">—</span>
                        ) : (
                          <ul className="inventory-vendor-list">
                            {line.vendor_stocks.map((v) => (
                              <li key={v.vendor_id}>
                                {v.vendor_name}: <strong>{v.quantity}</strong>
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td>
                        <strong>{line.total_quantity}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === 'transfer' && !loading && overview && (
        <form className="form admin-form admin-card" onSubmit={handleTransfer}>
          <h2>Mover inventario</h2>
          <p className="muted small">
            Transfiere unidades entre la tienda virtual y los vendedores, o de un vendedor a otro.
            El movimiento queda en el historial.
          </p>

          <label>
            Producto / variante
            <select
              required
              value={selectedLineKey}
              onChange={(e) => setSelectedLineKey(e.target.value)}
            >
              {overview.lines.map((line) => (
                <option key={lineKey(line)} value={lineKey(line)}>
                  {lineOptionLabel(line)}
                </option>
              ))}
            </select>
          </label>

          {selectedLine && (
            <p className="muted small inventory-transfer-hint">
              Tienda: {selectedLine.store_quantity} uds.
              {selectedLine.vendor_stocks.length > 0 &&
                ` · Vendedores: ${selectedLine.vendor_stocks
                  .map((v) => `${v.vendor_name} (${v.quantity})`)
                  .join(', ')}`}
            </p>
          )}

          <div className="admin-vendor-panels">
            <fieldset className="vendor-stock-source-fieldset">
              <legend>Origen</legend>
              <label className="radio-inline">
                <input
                  type="radio"
                  name="fromLocation"
                  checked={fromLocation === 'store'}
                  onChange={() => {
                    setFromLocation('store')
                    setFromVendorId('')
                  }}
                />
                Tienda virtual
              </label>
              <label className="radio-inline">
                <input
                  type="radio"
                  name="fromLocation"
                  checked={fromLocation === 'vendor'}
                  onChange={() => setFromLocation('vendor')}
                />
                Vendedor
              </label>
              {fromLocation === 'vendor' && (
                <select
                  required
                  value={fromVendorId}
                  onChange={(e) => setFromVendorId(e.target.value)}
                >
                  <option value="">Seleccionar vendedor…</option>
                  {overview.vendors.map((v) => (
                    <option key={v.vendor_id} value={v.vendor_id}>
                      {v.vendor_name}
                    </option>
                  ))}
                </select>
              )}
            </fieldset>

            <fieldset className="vendor-stock-source-fieldset">
              <legend>Destino</legend>
              <label className="radio-inline">
                <input
                  type="radio"
                  name="toLocation"
                  checked={toLocation === 'store'}
                  onChange={() => {
                    setToLocation('store')
                    setToVendorId('')
                  }}
                />
                Tienda virtual
              </label>
              <label className="radio-inline">
                <input
                  type="radio"
                  name="toLocation"
                  checked={toLocation === 'vendor'}
                  onChange={() => setToLocation('vendor')}
                />
                Vendedor
              </label>
              {toLocation === 'vendor' && (
                <select
                  required
                  value={toVendorId}
                  onChange={(e) => setToVendorId(e.target.value)}
                >
                  <option value="">Seleccionar vendedor…</option>
                  {overview.vendors.map((v) => (
                    <option key={v.vendor_id} value={v.vendor_id}>
                      {v.vendor_name}
                    </option>
                  ))}
                </select>
              )}
            </fieldset>
          </div>

          <label>
            Cantidad
            <input
              type="number"
              min={1}
              max={maxTransferQty || undefined}
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
            {maxTransferQty > 0 && (
              <span className="muted small"> Máximo en origen: {maxTransferQty}</span>
            )}
          </label>

          <label>
            Notas (motivo del movimiento)
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Devolución a bodega, reasignación a vendedor zona norte"
            />
          </label>

          <button type="submit" className="btn btn-primary" disabled={submitting || maxTransferQty <= 0}>
            {submitting ? 'Moviendo…' : 'Registrar movimiento'}
          </button>
        </form>
      )}

      {tab === 'history' && !loading && (
        <>
          {movements.length === 0 ? (
            <p className="muted">Aún no hay movimientos registrados.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Producto</th>
                    <th>Cant.</th>
                    <th>Movimiento</th>
                    <th>Notas</th>
                    <th>Registrado por</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td>{new Date(m.created_at).toLocaleString('es-CO')}</td>
                      <td>
                        {m.product_name}
                        {(m.size_label || m.color_label) &&
                          ` · ${variantOptionLabel({
                            size_label: m.size_label,
                            color_label: m.color_label,
                          } as { size_label: string; color_label: string })}`}
                      </td>
                      <td>{m.quantity}</td>
                      <td>{movementSummary(m)}</td>
                      <td>{m.notes || '—'}</td>
                      <td>{m.created_by_name || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
