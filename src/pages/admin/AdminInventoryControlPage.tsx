import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { fetchAdminProducts } from '@/lib/admin'
import { variantOptionLabel } from '@/lib/variants'
import { formatSupabaseError } from '@/lib/supabaseError'
import { formatPrice, parseOptionalCop } from '@/lib/format'
import {
  applyInventoryEntry,
  fetchInventoryKardex,
  fetchInventoryMovements,
  fetchInventoryOverview,
  lineCostPrice,
  lineMerchandiseValue,
  movementKindLabel,
  movementSummary,
  overviewWarehouses,
  summarizeInventoryValuation,
  transferInventory,
  warehouseQuantityForLine,
  type InventoryLocation,
  type InventoryMovement,
  type InventoryMovementKind,
  type InventoryOverviewLine,
  type KardexRow,
} from '@/lib/inventoryControl'
import { emailResultNote, sendVendorInventoryEmail } from '@/lib/accountEmails'
import type { Product } from '@/types/database'

type Tab = 'overview' | 'entry' | 'transfer' | 'history' | 'kardex'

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
  const [products, setProducts] = useState<Product[]>([])
  const [entryKind, setEntryKind] = useState<InventoryMovementKind>('entrada_inicial')
  const [entryProductId, setEntryProductId] = useState('')
  const [entryVariantId, setEntryVariantId] = useState('')
  const [entryQty, setEntryQty] = useState('1')
  const [entryCost, setEntryCost] = useState('')
  const [entryNotes, setEntryNotes] = useState('')
  const [kardexProductId, setKardexProductId] = useState('')
  const [kardexVariantId, setKardexVariantId] = useState('')
  const [kardexRows, setKardexRows] = useState<KardexRow[]>([])

  const selectedLine = overview?.lines.find((l) => lineKey(l) === selectedLineKey) ?? null

  const costByProduct = useMemo(() => {
    const map = new Map<string, number>()
    for (const product of products) {
      if (product.cost_price != null && product.cost_price > 0) {
        map.set(product.id, product.cost_price)
      }
    }
    return map
  }, [products])

  const warehouses = useMemo(
    () => (overview ? overviewWarehouses(overview) : []),
    [overview]
  )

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

  const overviewValuation = useMemo(() => {
    if (!overview) return null
    return summarizeInventoryValuation({ ...overview, lines: filteredLines }, costByProduct)
  }, [overview, filteredLines, costByProduct])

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
      const [ov, mov, prods] = await Promise.all([
        fetchInventoryOverview(),
        fetchInventoryMovements(100),
        fetchAdminProducts(),
      ])
      setOverview(ov)
      setMovements(mov)
      setProducts(prods.filter((p) => p.is_active))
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
      setProducts([])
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
      const mailErrors: string[] = []
      if (toLocation === 'vendor' && toVendorId) {
        const err = await sendVendorInventoryEmail({
          kind: 'entrega',
          vendorId: toVendorId,
          productId: selectedLine.product_id,
          variantId: selectedLine.variant_id,
          quantity: qty,
          notes,
        })
        if (err) mailErrors.push(err)
      }
      if (fromLocation === 'vendor' && fromVendorId) {
        const err = await sendVendorInventoryEmail({
          kind: 'devolucion',
          vendorId: fromVendorId,
          productId: selectedLine.product_id,
          variantId: selectedLine.variant_id,
          quantity: qty,
          notes,
        })
        if (err) mailErrors.push(err)
      }
      setSuccess(
        emailResultNote(
          mailErrors[0] ?? null,
          'Movimiento registrado. Si afectó a un vendedor, se envió el resumen de inventario y cartera.'
        )
      )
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

  const entryProduct = products.find((p) => p.id === entryProductId)
  const kardexProduct = products.find((p) => p.id === kardexProductId)

  async function handleEntry(e: FormEvent) {
    e.preventDefault()
    const qty = Number(entryQty)
    const needsNotes = ['ajuste_negativo', 'perdida', 'dano', 'obsequio', 'consumo_interno'].includes(
      entryKind
    )
    if (!entryProductId || !Number.isFinite(qty) || qty <= 0) {
      setError('Indica producto y cantidad.')
      return
    }
    if (needsNotes && !entryNotes.trim()) {
      setError('Indica el motivo del ajuste, pérdida o baja.')
      return
    }
    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      await applyInventoryEntry({
        kind: entryKind,
        productId: entryProductId,
        variantId: entryVariantId || null,
        quantity: qty,
        location: 'store',
        unitCost: parseOptionalCop(entryCost),
        notes: entryNotes,
      })
      setSuccess('Movimiento de inventario registrado. El stock se actualizó con el movimiento.')
      setEntryQty('1')
      setEntryNotes('')
      await load()
      setTab('history')
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleLoadKardex(e: FormEvent) {
    e.preventDefault()
    if (!kardexProductId) {
      setError('Elige un producto para ver el kardex.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      setKardexRows(
        await fetchInventoryKardex(kardexProductId, kardexVariantId || null)
      )
    } catch (err) {
      setError(formatSupabaseError(err))
      setKardexRows([])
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
        Existencias por talla, color y bodega. El valor de mercancía usa el precio de compra del
        producto. El saldo no se edita a mano: entra con compra o entrada inicial, se mueve con
        traslados y baja con ajustes.
      </p>

      <div className="admin-tabs">
        {(
          [
            ['overview', 'Vista general'],
            ['entry', 'Entrada / ajuste'],
            ['transfer', 'Mover a vendedor'],
            ['kardex', 'Kardex'],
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
            <>
              {overviewValuation && (
                <>
                  <p className="muted small inventory-value-summary">
                    Valor total de mercancía (precio de compra):{' '}
                    <strong>{formatPrice(overviewValuation.total_value)}</strong>
                    {' · '}
                    {overviewValuation.total_quantity} uds.
                  </p>
                  <p className="muted small inventory-value-by-warehouse">
                    {overviewValuation.warehouses.map((w, i) => (
                      <span key={w.warehouse_id}>
                        {i > 0 ? ' · ' : ''}
                        {w.name}: <strong>{formatPrice(w.value)}</strong> ({w.quantity} uds.)
                      </span>
                    ))}
                    {' · '}
                    Vendedores: <strong>{formatPrice(overviewValuation.vendors.value)}</strong> (
                    {overviewValuation.vendors.quantity} uds.)
                  </p>
                </>
              )}
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th>Variante</th>
                      {warehouses.map((w) => (
                        <th key={w.id} className="num">
                          {w.name}
                        </th>
                      ))}
                      <th>Vendedores</th>
                      <th className="num">Total</th>
                      <th className="num">Valor (compra)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLines.map((line) => {
                      const cost = lineCostPrice(line, costByProduct)
                      const value = lineMerchandiseValue(line, costByProduct)
                      return (
                        <tr key={lineKey(line)}>
                          <td>{line.product_name}</td>
                          <td>{variantLabel(line)}</td>
                          {warehouses.map((w) => (
                            <td key={w.id} className="num">
                              {warehouseQuantityForLine(line, w)}
                            </td>
                          ))}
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
                          <td className="num">
                            <strong>{line.total_quantity}</strong>
                          </td>
                          <td className="num">
                            {cost > 0 ? (
                              <strong>{formatPrice(value)}</strong>
                            ) : (
                              <span className="muted">Sin precio de compra</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2}>Unidades</td>
                      {overviewValuation?.warehouses.map((w) => (
                        <td key={w.warehouse_id} className="num">
                          {w.quantity}
                        </td>
                      ))}
                      <td className="num">{overviewValuation?.vendors.quantity ?? 0}</td>
                      <td className="num">{overviewValuation?.total_quantity ?? 0}</td>
                      <td className="num">{formatPrice(overviewValuation?.total_value ?? 0)}</td>
                    </tr>
                    <tr>
                      <td colSpan={2}>Valor (compra)</td>
                      {overviewValuation?.warehouses.map((w) => (
                        <td key={`${w.warehouse_id}-value`} className="num">
                          {formatPrice(w.value)}
                        </td>
                      ))}
                      <td className="num">{formatPrice(overviewValuation?.vendors.value ?? 0)}</td>
                      <td colSpan={2} className="num">
                        {formatPrice(overviewValuation?.total_value ?? 0)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {tab === 'entry' && !loading && (
        <form className="form admin-form admin-card" onSubmit={handleEntry}>
          <h2>Entrada o ajuste</h2>
          <p className="muted small">
            Usa entrada inicial o compra para cargar mercancía. Ajuste (−), pérdida o daño descuentan
            stock con evidencia. No cambia tallas ni colores del catálogo.
          </p>
          <label>
            Tipo
            <select
              value={entryKind}
              onChange={(e) => setEntryKind(e.target.value as InventoryMovementKind)}
            >
              <option value="entrada_inicial">Entrada inicial</option>
              <option value="compra">Compra a proveedor</option>
              <option value="ajuste_positivo">Ajuste sobrante (+)</option>
              <option value="ajuste_negativo">Ajuste faltante (−)</option>
              <option value="perdida">Pérdida</option>
              <option value="dano">Daño / avería</option>
            </select>
          </label>
          <label>
            Producto
            <select
              required
              value={entryProductId}
              onChange={(e) => {
                setEntryProductId(e.target.value)
                setEntryVariantId('')
              }}
            >
              <option value="">Seleccionar…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {entryProduct && (entryProduct.product_variants?.length ?? 0) > 0 && (
            <label>
              Talla / color
              <select
                required
                value={entryVariantId}
                onChange={(e) => setEntryVariantId(e.target.value)}
              >
                <option value="">Seleccionar variante…</option>
                {entryProduct.product_variants?.map((v) => (
                  <option key={v.id} value={v.id}>
                    {variantOptionLabel(v)} (stock {v.stock})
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
              value={entryQty}
              onChange={(e) => setEntryQty(e.target.value)}
            />
          </label>
          <label>
            Costo unitario (opcional)
            <input
              type="number"
              min={0}
              value={entryCost}
              onChange={(e) => setEntryCost(e.target.value)}
            />
          </label>
          <label>
            Observación
            <textarea
              rows={2}
              value={entryNotes}
              onChange={(e) => setEntryNotes(e.target.value)}
              placeholder="Factura proveedor, conteo físico, motivo del ajuste"
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Guardando…' : 'Registrar movimiento'}
          </button>
        </form>
      )}

      {tab === 'kardex' && !loading && (
        <form className="form admin-form admin-card" onSubmit={handleLoadKardex}>
          <h2>Kardex por producto</h2>
          <label>
            Producto
            <select
              required
              value={kardexProductId}
              onChange={(e) => {
                setKardexProductId(e.target.value)
                setKardexVariantId('')
                setKardexRows([])
              }}
            >
              <option value="">Seleccionar…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {kardexProduct && (kardexProduct.product_variants?.length ?? 0) > 0 && (
            <label>
              Talla / color
              <select
                value={kardexVariantId}
                onChange={(e) => setKardexVariantId(e.target.value)}
              >
                <option value="">Todas / único</option>
                {kardexProduct.product_variants?.map((v) => (
                  <option key={v.id} value={v.id}>
                    {variantOptionLabel(v)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            Consultar kardex
          </button>
          {kardexRows.length > 0 && (
            <div className="table-wrap" style={{ marginTop: '1rem' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Tipo</th>
                    <th>Talla / color</th>
                    <th>Cant.</th>
                    <th>Tienda Δ</th>
                    <th>Saldo tienda</th>
                    <th>Notas</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    let running = 0
                    return kardexRows.map((row) => {
                      running += row.store_delta
                      const variant =
                        row.size_label || row.color_label
                          ? variantOptionLabel({
                              size_label: row.size_label,
                              color_label: row.color_label,
                            } as { size_label: string; color_label: string })
                          : 'Único'
                      return (
                        <tr key={row.id}>
                          <td>{new Date(row.created_at).toLocaleString('es-CO')}</td>
                          <td>{movementKindLabel(row.movement_kind)}</td>
                          <td>{variant}</td>
                          <td>{row.quantity}</td>
                          <td>{row.store_delta > 0 ? `+${row.store_delta}` : row.store_delta}</td>
                          <td>{running}</td>
                          <td>{row.notes || '—'}</td>
                        </tr>
                      )
                    })
                  })()}
                </tbody>
              </table>
            </div>
          )}
          {!submitting && kardexProductId && kardexRows.length === 0 && (
            <p className="muted" style={{ marginTop: '1rem' }}>
              Sin movimientos para este producto.
            </p>
          )}
        </form>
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
                    <th>Tipo</th>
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
                      <td>{movementKindLabel(m.movement_kind)}</td>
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
