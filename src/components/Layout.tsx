import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { BrandLogo } from '@/components/BrandLogo'
import { CategoryTreeNav } from '@/components/CategoryTreeNav'
import { PriceSort } from '@/components/PriceSort'
import { WhatsappFab } from '@/components/WhatsappFab'
import { useCart } from '@/context/CartContext'
import { useAuth } from '@/context/AuthContext'
import { fetchCategories } from '@/lib/categories'
import { isSupabaseConfigured } from '@/lib/supabase'
import type { Category } from '@/types/database'

export function Layout() {
  const { itemCount } = useCart()
  const { isAdmin, isVendor, isStaff, signOut } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()
  const [categories, setCategories] = useState<Category[]>([])
  const [navbarHovered, setNavbarHovered] = useState(false)
  const showCatalogTools = !location.pathname.startsWith('/admin')

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {})
  }, [])

  function closeMenu() {
    setMenuOpen(false)
  }

  return (
    <div className="app">
      <div className="site-header">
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

        {categories.length > 0 && (
          <nav
            className="category-navbar"
            aria-label="Categorías de la tienda"
            onMouseEnter={() => setNavbarHovered(true)}
            onMouseLeave={() => setNavbarHovered(false)}
          >
            <div className="category-navbar-inner">
              <div className="category-navbar-row">
                <CategoryTreeNav
                  categories={categories}
                  linkMode
                  variant="bar"
                  showSpecials
                  navbarHovered={navbarHovered}
                />
                {showCatalogTools && <PriceSort variant="compact" />}
              </div>
            </div>
          </nav>
        )}
      </div>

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
