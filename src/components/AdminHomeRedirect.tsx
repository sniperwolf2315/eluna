import { Navigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage'

export function AdminHomeRedirect() {
  const { isAdmin, isVendor, loading } = useAuth()

  if (loading) {
    return <div className="page-center">Cargando…</div>
  }

  if (isAdmin) {
    return <AdminDashboardPage />
  }

  if (isVendor) {
    return <Navigate to="/admin/inventario" replace />
  }

  return <Navigate to="/admin/login" replace />
}
