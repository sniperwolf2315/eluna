import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '@/context/AuthContext'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  createAdminUser,
  deleteAdminUser,
  fetchAdminUsers,
  updateAdminUser,
  type AdminUser,
} from '@/lib/users'
import { IconButton } from '@/components/IconButton'

const emptyForm = {
  email: '',
  password: '',
  full_name: '',
  is_admin: false,
  is_vendor: false,
}

export function AdminUsersPage() {
  const { user: currentUser } = useAuth()
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [newPassword, setNewPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    setFormError(null)
    try {
      setUsers(await fetchAdminUsers())
    } catch (err) {
      setFormError(formatSupabaseError(err))
      setUsers([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  function resetForm() {
    setEditingId(null)
    setForm(emptyForm)
    setNewPassword('')
    setShowForm(false)
    setFormError(null)
  }

  function openCreate() {
    setEditingId(null)
    setForm(emptyForm)
    setNewPassword('')
    setFormError(null)
    setShowForm(true)
  }

  function startEdit(u: AdminUser) {
    setEditingId(u.id)
    setForm({
      email: u.email,
      password: '',
      full_name: u.full_name ?? '',
      is_admin: u.is_admin,
      is_vendor: u.is_vendor,
    })
    setNewPassword('')
    setFormError(null)
    setShowForm(true)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setFormError(null)
    try {
      if (editingId) {
        const updated = await updateAdminUser({
          userId: editingId,
          full_name: form.full_name,
          is_admin: form.is_admin,
          is_vendor: form.is_vendor,
          password: newPassword || undefined,
        })
        setUsers(updated)
      } else {
        const updated = await createAdminUser({
          email: form.email,
          password: form.password,
          full_name: form.full_name,
          is_admin: form.is_admin,
          is_vendor: form.is_vendor,
        })
        setUsers(updated)
      }
      resetForm()
    } catch (err) {
      setFormError(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar este usuario? Esta acción no se puede deshacer.')) return
    setFormError(null)
    try {
      setUsers(await deleteAdminUser(id))
      if (editingId === id) resetForm()
    } catch (err) {
      setFormError(formatSupabaseError(err))
    }
  }

  async function toggleAdmin(u: AdminUser) {
    if (u.id === currentUser?.id && u.is_admin) {
      alert('No puedes quitarte el rol de administrador a ti mismo.')
      return
    }
    setFormError(null)
    try {
      setUsers(
        await updateAdminUser({
          userId: u.id,
          is_admin: !u.is_admin,
        })
      )
    } catch (err) {
      setFormError(formatSupabaseError(err))
    }
  }

  async function toggleVendor(u: AdminUser) {
    setFormError(null)
    try {
      setUsers(
        await updateAdminUser({
          userId: u.id,
          is_vendor: !u.is_vendor,
        })
      )
    } catch (err) {
      setFormError(formatSupabaseError(err))
    }
  }

  return (
    <div>
      <div className="section-header">
        <h1>Usuarios</h1>
        <IconButton
          icon={showForm && !editingId ? 'cancel' : 'plus'}
          variant={showForm && !editingId ? 'ghost' : 'primary'}
          label={showForm && !editingId ? 'Cancelar' : 'Nuevo usuario'}
          onClick={() => (showForm && !editingId ? resetForm() : openCreate())}
        />
      </div>

      <p className="muted">
        Crea cuentas para el equipo, asigna rol de administrador o vendedor y restablece
        contraseñas.
      </p>

      {formError && <p className="error-text admin-alert">{formError}</p>}

      {showForm && (
        <form className="form admin-form admin-form-wide" onSubmit={handleSubmit}>
          <h2>{editingId ? 'Editar usuario' : 'Nuevo usuario'}</h2>

          {!editingId && (
            <>
              <label>
                Correo *
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                />
              </label>
              <label>
                Contraseña *
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                />
              </label>
            </>
          )}

          {editingId && (
            <>
              <p className="muted">
                <strong>{form.email}</strong>
              </p>
              <label>
                Nueva contraseña (opcional)
                <input
                  type="password"
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Dejar vacío para no cambiar"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </label>
            </>
          )}

          <label>
            Nombre
            <input
              value={form.full_name}
              onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
            />
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.is_admin}
              disabled={editingId === currentUser?.id}
              onChange={(e) => setForm((f) => ({ ...f, is_admin: e.target.checked }))}
            />
            Administrador (panel completo)
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.is_vendor}
              onChange={(e) => setForm((f) => ({ ...f, is_vendor: e.target.checked }))}
            />
            Vendedor (inventario y apartados físicos)
          </label>

          <div className="form-actions">
            <IconButton
              type="submit"
              icon={editingId ? 'save' : 'plus'}
              variant="primary"
              label={submitting ? 'Guardando…' : editingId ? 'Actualizar usuario' : 'Crear usuario'}
              busy={submitting}
              disabled={submitting}
            />
            <IconButton icon="cancel" label="Cancelar" onClick={resetForm} />
          </div>
        </form>
      )}

      {loading && <p className="muted">Cargando…</p>}

      {!loading && users.length === 0 && !formError && (
        <p className="muted">No hay usuarios registrados.</p>
      )}

      {users.length > 0 && (
        <div className="admin-user-list">
          {users.map((u) => (
            <article key={u.id} className="admin-card admin-user-card">
              <div className="admin-user-main">
                <div>
                  <strong>{u.full_name || u.email}</strong>
                  {u.full_name && <p className="muted small">{u.email}</p>}
                </div>
                <div className="admin-user-badges">
                  {u.is_admin && <span className="tag tag-info">Admin</span>}
                  {u.is_vendor && <span className="tag tag-warn">Vendedor</span>}
                  {!u.is_admin && !u.is_vendor && (
                    <span className="tag tag-muted">Cliente</span>
                  )}
                  {u.id === currentUser?.id && <span className="tag tag-ok">Tú</span>}
                </div>
              </div>
              <p className="muted small">
                Registro: {new Date(u.created_at).toLocaleDateString('es-CO')}
              </p>
              <div className="admin-card-actions">
                <IconButton
                  icon="edit"
                  label={`Editar ${u.full_name || u.email}`}
                  onClick={() => startEdit(u)}
                />
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={u.id === currentUser?.id}
                  onClick={() => toggleAdmin(u)}
                >
                  {u.is_admin ? 'Quitar admin' : 'Hacer admin'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => toggleVendor(u)}
                >
                  {u.is_vendor ? 'Quitar vendedor' : 'Hacer vendedor'}
                </button>
                <IconButton
                  icon="trash"
                  variant="danger"
                  label={`Eliminar ${u.full_name || u.email}`}
                  disabled={u.id === currentUser?.id}
                  onClick={() => handleDelete(u.id)}
                />
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
