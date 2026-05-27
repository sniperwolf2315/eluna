import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { BrandLogo } from '@/components/BrandLogo'
import { useAuth } from '@/context/AuthContext'

export function AdminLoginPage() {
  const { signIn, isAdmin, loading } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!loading && isAdmin) {
    return <Navigate to="/admin" replace />
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await signIn(email, password)
    } catch {
      setError('Credenciales incorrectas.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="page page-center auth-page">
      <div className="auth-card">
        <BrandLogo to="/" className="brand-logo--centered" />
        <h1>Admin</h1>
        <p className="muted">Inicia sesión con tu cuenta de administrador.</p>
        <form className="form" onSubmit={handleSubmit}>
          <label>
            Correo
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Contraseña
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && <p className="error-text">{error}</p>}
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
        <Link to="/">← Volver a la tienda</Link>
      </div>
    </div>
  )
}
