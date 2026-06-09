import { useState } from 'react'
import { Link, Outlet } from 'react-router-dom'
import { BrandLogo } from '@/components/BrandLogo'
import { WhatsappFab } from '@/components/WhatsappFab'
import { useCart } from '@/context/CartContext'
import { useAuth } from '@/context/AuthContext'
import { isSupabaseConfigured } from '@/lib/supabase'

export function Layout() {
  const { itemCount } = useCart()
  const { isAdmin, isVendor, isStaff, signOut } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)

  function closeMenu() {
    setMenuOpen(false)
  }

  return (
    <div className="app">
      <header className="header">
        <BrandLogo to="/" onClick={closeMenu} />
        <button
          type="button"
          className="nav-toggle"
          aria-expanded={menuOpen}
          aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <span />
          <span />
          <span />
        </button>
        <nav className={`nav ${menuOpen ? 'nav-open' : ''}`}>
          <Link to="/productos" onClick={closeMenu}>
            Productos
          </Link>
          <Link to="/carrito" className="nav-cart" onClick={closeMenu}>
            Carrito
            {itemCount > 0 && <span className="badge">{itemCount}</span>}
          </Link>
          {isStaff ? (
            <>
              <Link
                to={isAdmin ? '/admin' : '/admin/inventario'}
                onClick={closeMenu}
              >
                {isVendor && !isAdmin ? 'Vendedor' : 'Admin'}
              </Link>
              <button
                type="button"
                className="btn-link"
                onClick={() => {
                  signOut()
                  closeMenu()
                }}
              >
                Salir
              </button>
            </>
          ) : (
            <Link to="/admin/login" onClick={closeMenu}>
              Admin
            </Link>
          )}
        </nav>
      </header>

      {!isSupabaseConfigured && (
        <div className="banner banner-warn">
          Configura tu archivo <code>.env</code> con las credenciales de Supabase para
          conectar la tienda.
        </div>
      )}

      <main className="main">
        <Outlet />
      </main>

      <footer className="footer">
        <p>© {new Date().getFullYear()} Eluna. Todos los derechos reservados.</p>
      </footer>

      <WhatsappFab />
    </div>
  )
}
