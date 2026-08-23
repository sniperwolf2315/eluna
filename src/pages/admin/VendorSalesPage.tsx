import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatPrice } from '@/lib/format'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  cancelVendorSale,
  confirmVendorSale,
  fetchVendorSales,
  stockSourceLabel,
  vendorSaleStatusLabel,
  type VendorSale,
} from '@/lib/vendorSales'
import { useAuth } from '@/context/AuthContext'
import { emailResultNote, sendSaleInvoiceEmail } from '@/lib/accountEmails'

export function VendorSalesPage() {
  const { isAdmin } = useAuth()
  const [sales, setSales] = useState<VendorSale[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actingId, setActingId] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      setSales(await fetchVendorSales())
    } catch (err) {
      setError(formatSupabaseError(err))
      setSales([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  async function handleConfirm(id: string) {
    if (!confirm('¿Confirmar esta venta física? El inventario ya fue descontado.')) return
    setActingId(id)
    setError(null)
    try {
      await confirmVendorSale(id)
      const mailError = await sendSaleInvoiceEmail('vendor', id)
      if (mailError) setError(emailResultNote(mailError, 'Venta confirmada.'))
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setActingId(null)
    }
  }

  async function handleCancel(id: string) {
    if (
      !confirm(
        '¿Cancelar este apartado? Las unidades volverán al catálogo o a tu inventario.'
      )
    ) {
      return
    }
    setActingId(id)
    setError(null)
    try {
      await cancelVendorSale(id)
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setActingId(null)
    }
  }

  const apartados = sales.filter((s) => s.status === 'apartado')

  return (
    <div>
      <div className="section-header">
        <h1>{isAdmin ? 'Ventas físicas' : 'Mis apartados'}</h1>
        {!isAdmin && (
          <Link to="/admin/catalogo" className="btn btn-primary">
            + Nuevo apartado
          </Link>
        )}
      </div>

      <p className="muted">
        {isAdmin
          ? 'Apartados creados por vendedores. Confirma la venta cuando el pago esté listo o cancela para liberar stock.'
          : 'Tus apartados quedan reservados hasta que un administrador confirme la venta.'}
      </p>

      {error && <p className="error-text admin-alert">{error}</p>}
      {loading && <p className="muted">Cargando…</p>}

      {!loading && apartados.length > 0 && (
        <p className="tag tag-info admin-inline-tag">
          {apartados.length} apartado{apartados.length === 1 ? '' : 's'} pendiente
          {apartados.length === 1 ? '' : 's'}
        </p>
      )}

      {!loading && sales.length === 0 && (
        <p className="muted">No hay ventas físicas registradas.</p>
      )}

      <div className="admin-order-list">
        {sales.map((sale) => (
          <article key={sale.id} className="admin-card admin-order-card">
            <div className="admin-order-head">
              <div>
                <strong>
                  {sale.customer_name || 'Sin nombre de cliente'}
                </strong>
                <p className="muted small">
                  {new Date(sale.created_at).toLocaleString('es-CO')}
                  {isAdmin && sale.vendor_name ? ` · ${sale.vendor_name}` : ''}
                </p>
              </div>
              <span
                className={`tag ${
                  sale.status === 'apartado'
                    ? 'tag-warn'
                    : sale.status === 'confirmado'
                      ? 'tag-ok'
                      : 'tag-muted'
                }`}
              >
                {vendorSaleStatusLabel(sale.status)}
              </span>
            </div>

            {sale.customer_phone && (
              <p className="muted small">Tel: {sale.customer_phone}</p>
            )}
            {sale.notes && <p className="muted small">{sale.notes}</p>}

            <ul className="admin-order-items">
              {sale.items.map((item) => (
                <li key={item.id}>
                  <span>
                    {item.product_name} × {item.quantity}
                    {item.stock_source && (
                      <span className="muted small"> · {stockSourceLabel(item.stock_source)}</span>
                    )}
                  </span>
                  <span className="muted small">
                    {isAdmin ? (
                      <>
                        Vendedor {formatPrice(item.unit_price)}
                        {item.retail_price !== item.unit_price && (
                          <> · Tienda {formatPrice(item.retail_price)}</>
                        )}
                      </>
                    ) : (
                      formatPrice(item.unit_price)
                    )}
                  </span>
                  <strong>{formatPrice(item.line_total)}</strong>
                </li>
              ))}
            </ul>

            <p className="admin-order-total">
              {isAdmin ? 'Total vendedor' : 'Total'}: <strong>{formatPrice(sale.total)}</strong>
            </p>

            {sale.status === 'apartado' && (
              <div className="admin-card-actions">
                {isAdmin && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={actingId === sale.id}
                    onClick={() => handleConfirm(sale.id)}
                  >
                    {actingId === sale.id ? '…' : 'Confirmar venta'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={actingId === sale.id}
                  onClick={() => handleCancel(sale.id)}
                >
                  Cancelar apartado
                </button>
              </div>
            )}

            {sale.status === 'confirmado' && sale.confirmed_at && (
              <p className="muted small">
                Confirmado: {new Date(sale.confirmed_at).toLocaleString('es-CO')}
              </p>
            )}
          </article>
        ))}
      </div>
    </div>
  )
}
