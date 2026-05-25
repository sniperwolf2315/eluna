import { useEffect, useState, type FormEvent } from 'react'
import {
  createCategory,
  deleteCategory,
  fetchCategories,
  updateCategory,
} from '@/lib/admin'
import type { Category } from '@/types/database'

export function AdminCategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function load() {
    fetchCategories()
      .then(setCategories)
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
  }, [])

  function resetForm() {
    setEditingId(null)
    setName('')
    setDescription('')
    setShowForm(false)
  }

  function startEdit(cat: Category) {
    setEditingId(cat.id)
    setName(cat.name)
    setDescription(cat.description ?? '')
    setShowForm(true)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    try {
      if (editingId) {
        await updateCategory(editingId, { name, description })
      } else {
        await createCategory({ name, description })
      }
      resetForm()
      load()
    } catch {
      alert('Error al guardar categoría. ¿El nombre ya existe?')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar categoría? Los productos quedarán sin categoría.')) return
    try {
      await deleteCategory(id)
      setCategories((c) => c.filter((x) => x.id !== id))
    } catch {
      alert('No se pudo eliminar. Puede tener productos asociados.')
    }
  }

  return (
    <div>
      <div className="section-header">
        <h1>Categorías</h1>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            if (showForm && !editingId) resetForm()
            else {
              resetForm()
              setShowForm(true)
            }
          }}
        >
          {showForm && !editingId ? 'Cancelar' : '+ Nueva categoría'}
        </button>
      </div>

      {showForm && (
        <form className="form admin-form" onSubmit={handleSubmit}>
          <h2>{editingId ? 'Editar categoría' : 'Nueva categoría'}</h2>
          <label>
            Nombre *
            <input required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Descripción
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Guardando…' : editingId ? 'Actualizar' : 'Crear'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={resetForm}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {loading && <p className="muted">Cargando…</p>}

      <div className="admin-cards">
        {categories.map((cat) => (
          <article key={cat.id} className="admin-card">
            <h3>{cat.name}</h3>
            <p className="muted small">/{cat.slug}</p>
            {cat.description && <p>{cat.description}</p>}
            <div className="admin-card-actions">
              <button type="button" className="btn btn-ghost" onClick={() => startEdit(cat)}>
                Editar
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => handleDelete(cat.id)}>
                Eliminar
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
