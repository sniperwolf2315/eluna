import { Link } from 'react-router-dom'
import { useCart } from '@/context/CartContext'
import { formatPrice, lineTotalCop } from '@/lib/format'

export function CartPage() {
  const { items, subtotal, updateQuantity, removeItem, clearCart, cartNotice, clearCartNotice } =
    useCart()

  if (items.length === 0) {
    return (
      <div className="page page-center">
        <h1>Carrito</h1>
        <p className="muted">Tu carrito está vacío.</p>
        <Link to="/productos" className="btn btn-primary">
          Ir a productos
        </Link>
      </div>
    )
  }

  return (
    <div className="page">
      <h1>Carrito</h1>
      {cartNotice && (
        <p className="admin-alert" role="status">
          {cartNotice}
          <button type="button" className="btn btn-ghost small" onClick={clearCartNotice}>
            Entendido
          </button>
        </p>
      )}
      <ul className="cart-list">
        {items.map((item) => (
          <li key={item.lineId} className="cart-item">
            <div className="cart-item-info">
              <Link to={`/productos/${item.slug}`}>{item.name}</Link>
              {(item.sizeLabel || item.colorLabel) && (
                <p className="cart-item-size">
                  {item.sizeLabel && (
                    <>
                      Talla: <strong>{item.sizeLabel}</strong>
                    </>
                  )}
                  {item.sizeLabel && item.colorLabel && ' · '}
                  {item.colorLabel && (
                    <>
                      Color: <strong>{item.colorLabel}</strong>
                    </>
                  )}
                </p>
              )}
              <p>{formatPrice(item.price)} c/u</p>
            </div>
            <div className="cart-item-actions">
              <input
                type="number"
                min={1}
                max={item.stock}
                value={item.quantity}
                onChange={(e) =>
                  updateQuantity(item.lineId, Number(e.target.value))
                }
              />
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => removeItem(item.lineId)}
              >
                Quitar
              </button>
            </div>
            <p className="cart-item-total">
              {formatPrice(lineTotalCop(item.price, item.quantity))}
            </p>
          </li>
        ))}
      </ul>

      <div className="cart-summary">
        <p>
          <strong>Subtotal:</strong> {formatPrice(subtotal)}
        </p>
        <div className="cart-summary-actions">
          <button type="button" className="btn btn-ghost" onClick={clearCart}>
            Vaciar carrito
          </button>
          <Link to="/checkout" className="btn btn-primary">
            Continuar al checkout
          </Link>
        </div>
      </div>
    </div>
  )
}
