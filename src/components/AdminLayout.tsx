import { Link, Navigate, Outlet } from 'react-router-dom'
import { BrandLogo } from '@/components/BrandLogo'
import { useAuth } from '@/context/AuthContext'

export function AdminLayout() {
  const { isAdmin, isVendor, isStaff, session, profile, loading } = useAuth()
  const profilePending = Boolean(session?.user && profile === null)

  if (loading || profilePending) {
    return <div className="page-center">Cargando…</div>
  }

  if (!isStaff) {
    return <Navigate to="/admin/login" replace />
  }

  const homePath = isAdmin ? '/admin' : '/admin/catalogo'

  return (
    <div className="admin">
      <aside className="admin-sidebar">
        <BrandLogo to={homePath} />
        <p className="admin-label">{isAdmin ? 'Panel admin' : 'Vendedor'}</p>
        <nav>
          {isAdmin && (
            <>
              <Link to="/admin">Dashboard</Link>
              <Link to="/admin/pedidos">Pedidos</Link>
              <Link to="/admin/vendedores">Vendedores</Link>
              <Link to="/admin/control-inventario">Inventario</Link>
              <Link to="/admin/ventas-fisicas">Ventas físicas</Link>
              <Link to="/admin/contabilidad">Contabilidad</Link>
              <Link to="/admin/productos">Productos</Link>
              <Link to="/admin/categorias">Categorías</Link>
              <Link to="/admin/proveedores">Proveedores</Link>
              <Link to="/admin/usuarios">Usuarios</Link>
              <Link to="/admin/configuracion">Configuración</Link>
            </>
          )}
          {isVendor && (
            <>
              <Link to="/admin/catalogo">Catálogo</Link>
              <Link to="/admin/inventario">Inventario</Link>
              <Link to="/admin/movimientos">Movimientos</Link>
              <Link to="/admin/mi-cartera">Mi cartera</Link>
              <Link to="/admin/apartados">Mis apartados</Link>
            </>
          )}
        </nav>
        <Link to="/" className="admin-back">
          ← Volver a la tienda
        </Link>
      </aside>
      <div className="admin-content">
        <Outlet />
      </div>
    </div>
  )
}
