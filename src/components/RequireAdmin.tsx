import { Navigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import type { ReactNode } from 'react'

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { isAdmin, isStaff, session, profile, loading } = useAuth()
  const profilePending = Boolean(session?.user && profile === null)

  if (loading || profilePending) {
    return <div className="page-center">Cargando…</div>
  }

  if (!isAdmin) {
    return <Navigate to={isStaff ? '/admin/inventario' : '/admin/login'} replace />
  }

  return children
}
