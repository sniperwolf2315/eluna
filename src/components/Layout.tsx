import { Link, Outlet } from 'react-router-dom'
import { useCart } from '@/context/CartContext'
import { useAuth } from '@/context/AuthContext'
import { isSupabaseConfigured } from '@/lib/supabase'

export function Layout() {
  const { itemCount } = useCart()
  const { isAdmin, signOut } = useAuth()

  return (
    <div className="app">
      <header className="header">
        <Link to="/" className="logo">
          Eluna
        </Link>
        <nav className="nav">
          <Link to="/productos">Productos</Link>
          <Link to="/carrito" className="nav-cart">
            Carrito
            {itemCount > 0 && <span className="badge">{itemCount}</span>}
          </Link>
          {isAdmin ? (
            <>
              <Link to="/admin">Admin</Link>
              <button type="button" className="btn-link" onClick={() => signOut()}>
                Salir
              </button>
            </>
          ) : (
            <Link to="/admin/login">Admin</Link>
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
    </div>
  )
}
