import { Navigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { AdminOrdersPage } from '@/pages/admin/AdminOrdersPage'

export function AdminHomeRedirect() {
  const { isAdmin, isVendor, loading } = useAuth()

  if (loading) {
    return <div className="page-center">Cargando…</div>
  }

  if (isAdmin) {
    return <AdminOrdersPage />
  }

  if (isVendor) {
    return <Navigate to="/admin/inventario" replace />
  }

  return <Navigate to="/admin/login" replace />
}
