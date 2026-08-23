import { useEffect, useState, type FormEvent } from 'react'
import { CitySelect } from '@/components/CitySelect'
import { DbMigrationBanner } from '@/components/DbMigrationBanner'
import { CITIES_COLOMBIA } from '@/data/cities-colombia'
import { clearDbCapabilitiesCache, getDbCapabilities } from '@/lib/dbCapabilities'
import {
  createSupplier,
  deleteSupplier,
  fetchSuppliers,
  updateSupplier,
} from '@/lib/suppliers'
import { formatSupabaseError } from '@/lib/supabaseError'
import { IconButton } from '@/components/IconButton'
import type { Supplier } from '@/types/database'

const emptySupplier = {
  name: '',
  city: '',
  phone: '',
  email: '',
  notes: '',
  isActive: true,
}

export function AdminSuppliersPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptySupplier)
  const [submitting, setSubmitting] = useState(false)
  const [needsMigration, setNeedsMigration] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    setFormError(null)
    const caps = await getDbCapabilities()
    setNeedsMigration(!caps.suppliers)

    if (!caps.suppliers) {
      setSuppliers([])
      setLoading(false)
      return
    }

    try {
      setSuppliers(await fetchSuppliers())
    } catch (err) {
      setFormError(formatSupabaseError(err))
      setSuppliers([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  function resetForm() {
    setEditingId(null)
    setForm({ ...emptySupplier, city: CITIES_COLOMBIA[0] ?? '' })
    setShowForm(false)
    setFormError(null)
  }

  function openNewForm() {
    setEditingId(null)
    setForm({ ...emptySupplier, city: CITIES_COLOMBIA[0] ?? '' })
    setFormError(null)
    setShowForm(true)
  }

  function startEdit(s: Supplier) {
    setEditingId(s.id)
    setForm({
      name: s.name,
      city: s.city,
      phone: s.phone ?? '',
      email: s.email ?? '',
      notes: s.notes ?? '',
      isActive: s.is_active,
    })
    setShowForm(true)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)

    if (needsMigration) {
      setFormError('Falta la tabla suppliers. Ejecuta supabase/schema.sql (ver supabase/README.md).')
      return
    }
    if (!form.city) {
      setFormError('Selecciona la ciudad del proveedor.')
      return
    }

    setSubmitting(true)
    try {
      const input = {
        name: form.name,
        city: form.city,
        phone: form.phone,
        email: form.email,
        notes: form.notes,
        isActive: form.isActive,
      }
      if (editingId) {
        await updateSupplier(editingId, input)
      } else {
        await createSupplier(input)
      }
      clearDbCapabilitiesCache()
      resetForm()
      await load()
    } catch (err) {
      setFormError(formatSupabaseError(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar este proveedor? Los productos vinculados quedarán sin proveedor.')) return
    try {
      await deleteSupplier(id)
      setSuppliers((s) => s.filter((x) => x.id !== id))
    } catch {
      alert('No se pudo eliminar. Puede tener productos asociados.')
    }
  }

  return (
    <div>
      <div className="section-header">
        <h1>Proveedores</h1>
        <IconButton
          icon={showForm && !editingId ? 'cancel' : 'plus'}
          variant={showForm && !editingId ? 'ghost' : 'primary'}
          label={showForm && !editingId ? 'Cancelar' : 'Nuevo proveedor'}
          onClick={() => {
            if (showForm && !editingId) resetForm()
            else openNewForm()
          }}
        />
      </div>

      <p className="muted">
        Crea proveedores con ciudad estandarizada. Al crear un producto, solo eliges el proveedor de la lista.
      </p>

      {needsMigration && <DbMigrationBanner title="La tabla de proveedores no existe en Supabase" />}

      {showForm && (
        <form className="form admin-form" onSubmit={handleSubmit} noValidate>
          <h2>{editingId ? 'Editar proveedor' : 'Nuevo proveedor'}</h2>
          <label>
            Nombre *
            <input
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Ej. Textiles La 14"
            />
          </label>
          <CitySelect
            label="Ciudad"
            required
            hideEmptyOption
            value={form.city}
            onChange={(city) => setForm((f) => ({ ...f, city }))}
          />
          <div className="form-row">
            <label>
              Teléfono
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              />
            </label>
            <label>
              Correo
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              />
            </label>
          </div>
          <label>
            Notas
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
            />
            Activo
          </label>
          <div className="form-actions">
            <IconButton
              type="submit"
              icon={editingId ? 'save' : 'plus'}
              variant="primary"
              label={submitting ? 'Guardando…' : editingId ? 'Actualizar proveedor' : 'Crear proveedor'}
              busy={submitting}
              disabled={submitting || needsMigration}
            />
            <IconButton icon="cancel" label="Cancelar" onClick={resetForm} />
          </div>
          {formError && <p className="error-text">{formError}</p>}
        </form>
      )}

      {loading && <p className="muted">Cargando…</p>}

      <div className="admin-cards">
        {suppliers.map((s) => (
          <article key={s.id} className="admin-card">
            <h3>{s.name}</h3>
            <p className="muted small">{s.city}</p>
            {s.phone && <p className="small">{s.phone}</p>}
            {!s.is_active && <span className="tag tag-muted">Inactivo</span>}
            <div className="admin-card-actions">
              <IconButton icon="edit" label={`Editar ${s.name}`} onClick={() => startEdit(s)} />
              <IconButton
                icon="trash"
                variant="danger"
                label={`Eliminar ${s.name}`}
                onClick={() => handleDelete(s.id)}
              />
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
