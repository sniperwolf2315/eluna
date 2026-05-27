import { Link, Navigate, Outlet } from 'react-router-dom'
import { BrandLogo } from '@/components/BrandLogo'
import { useAuth } from '@/context/AuthContext'

export function AdminLayout() {
  const { isAdmin, loading } = useAuth()

  if (loading) {
    return <div className="page-center">Cargando…</div>
  }

  if (!isAdmin) {
    return <Navigate to="/admin/login" replace />
  }

  return (
    <div className="admin">
      <aside className="admin-sidebar">
        <BrandLogo to="/" />
        <p className="admin-label">Panel</p>
        <nav>
          <Link to="/admin">Pedidos</Link>
          <Link to="/admin/productos">Productos</Link>
          <Link to="/admin/categorias">Categorías</Link>
          <Link to="/admin/proveedores">Proveedores</Link>
          <Link to="/admin/usuarios">Usuarios</Link>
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
