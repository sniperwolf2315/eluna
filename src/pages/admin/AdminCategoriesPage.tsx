import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  createCategory,
  deleteCategory,
  fetchCategories,
  updateCategory,
} from '@/lib/admin'
import { buildCategoryTree, getChildren } from '@/lib/categories'
import type { Category } from '@/types/database'

export function AdminCategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [parentId, setParentId] = useState('')
  const [sortOrder, setSortOrder] = useState(0)
  const [submitting, setSubmitting] = useState(false)

  const { roots } = useMemo(() => buildCategoryTree(categories), [categories])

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
    setParentId('')
    setSortOrder(0)
    setShowForm(false)
  }

  function startEdit(cat: Category) {
    setEditingId(cat.id)
    setName(cat.name)
    setDescription(cat.description ?? '')
    setParentId(cat.parent_id ?? '')
    setSortOrder(cat.sort_order ?? 0)
    setShowForm(true)
  }

  function startSubcategory(parent: Category) {
    resetForm()
    setParentId(parent.id)
    setShowForm(true)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    try {
      const payload = {
        name,
        description,
        parentId: parentId || null,
        sortOrder,
      }
      if (editingId) {
        await updateCategory(editingId, payload)
      } else {
        await createCategory(payload)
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
    const children = getChildren(categories, id)
    const msg =
      children.length > 0
        ? '¿Eliminar categoría principal? Las subcategorías quedarán como principales.'
        : '¿Eliminar categoría? Los productos quedarán sin categoría.'
    if (!confirm(msg)) return
    try {
      await deleteCategory(id)
      setCategories((c) => c.filter((x) => x.id !== id))
      load()
    } catch {
      alert('No se pudo eliminar. Puede tener productos asociados.')
    }
  }

  function renderCategoryCard(cat: Category, depth = 0) {
    const children = getChildren(categories, cat.id)
    return (
      <div key={cat.id} className={depth > 0 ? 'admin-category-child' : undefined}>
        <article className="admin-card" style={depth > 0 ? { marginLeft: `${depth * 1.25}rem` } : undefined}>
          <h3>
            {depth > 0 && <span className="muted small">↳ </span>}
            {cat.name}
          </h3>
          <p className="muted small">/{cat.slug}</p>
          {cat.description && <p>{cat.description}</p>}
          <p className="muted small">Orden: {cat.sort_order}</p>
          <div className="admin-card-actions">
            {depth === 0 && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => startSubcategory(cat)}
              >
                + Subcategoría
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => startEdit(cat)}>
              Editar
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => handleDelete(cat.id)}>
              Eliminar
            </button>
          </div>
        </article>
        {children.map((child) => renderCategoryCard(child, depth + 1))}
      </div>
    )
  }

  const parentOptions = roots.filter((r) => r.id !== editingId)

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
          {showForm && !editingId ? 'Cancelar' : '+ Categoría principal'}
        </button>
      </div>

      <p className="muted small">
        Crea categorías principales y subcategorías. En la tienda, al elegir una principal se
        despliegan sus subcategorías.
      </p>

      {showForm && (
        <form className="form admin-form" onSubmit={handleSubmit}>
          <h2>
            {editingId
              ? 'Editar categoría'
              : parentId
                ? 'Nueva subcategoría'
                : 'Nueva categoría principal'}
          </h2>
          <label>
            Nombre *
            <input required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Categoría principal
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
            >
              <option value="">— Principal (sin padre) —</option>
              {parentOptions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Orden de visualización
            <input
              type="number"
              min={0}
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
            />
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
        {roots.map((cat) => renderCategoryCard(cat))}
      </div>
    </div>
  )
}
