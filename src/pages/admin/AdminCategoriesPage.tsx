import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  createCategory,
  deleteCategory,
  fetchCategories,
  updateCategory,
} from '@/lib/admin'
import { buildCategoryTree, getChildren } from '@/lib/categories'
import { formatSupabaseError } from '@/lib/supabaseError'
import { IconButton } from '@/components/IconButton'
import type { Category } from '@/types/database'

function nextSortOrder(categories: Category[], parentId: string | null): number {
  const siblings = categories.filter((c) => (c.parent_id ?? null) === parentId)
  if (!siblings.length) return 0
  return Math.max(...siblings.map((c) => c.sort_order ?? 0)) + 1
}

export function AdminCategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [parentId, setParentId] = useState('')
  const [parentLabel, setParentLabel] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [openParentIds, setOpenParentIds] = useState<Set<string>>(() => new Set())

  const { roots } = useMemo(() => buildCategoryTree(categories), [categories])

  function setParentListOpen(parentId: string, open: boolean) {
    setOpenParentIds((prev) => {
      const next = new Set(prev)
      if (open) next.add(parentId)
      else next.delete(parentId)
      return next
    })
  }

  async function reload() {
    const data = await fetchCategories()
    setCategories(data)
  }

  useEffect(() => {
    reload()
      .catch(() => setFormError('No se pudieron cargar las categorías.'))
      .finally(() => setLoading(false))
  }, [])

  function resetForm() {
    setEditingId(null)
    setName('')
    setParentId('')
    setParentLabel(null)
    setFormError(null)
    setShowForm(false)
  }

  function startCreatePrincipal() {
    resetForm()
    setShowForm(true)
  }

  function startEdit(cat: Category) {
    setEditingId(cat.id)
    setName(cat.name)
    setParentId(cat.parent_id ?? '')
    setParentLabel(null)
    setFormError(null)
    setShowForm(true)
  }

  function startSubcategory(parent: Category) {
    setEditingId(null)
    setName('')
    setParentId(parent.id)
    setParentLabel(parent.name)
    setFormError(null)
    setShowForm(true)
    setParentListOpen(parent.id, true)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setFormError('Escribe un nombre para la categoría.')
      return
    }

    setFormError(null)
    setSubmitting(true)
    try {
      const resolvedParentId = parentId || null

      if (editingId) {
        await updateCategory(editingId, {
          name: trimmed,
          parentId: resolvedParentId,
        })
      } else {
        await createCategory({
          name: trimmed,
          parentId: resolvedParentId,
          sortOrder: nextSortOrder(categories, resolvedParentId),
        })
      }

      await reload()
      if (resolvedParentId) setParentListOpen(resolvedParentId, true)
      resetForm()
    } catch (err) {
      setFormError(formatSupabaseError(err))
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
      await reload()
    } catch (err) {
      setFormError(formatSupabaseError(err))
    }
  }

  function renderRootCategory(cat: Category) {
    const children = getChildren(categories, cat.id)
    const subLabel =
      children.length === 1
        ? '1 subcategoría'
        : `${children.length} subcategorías`

    return (
      <article key={cat.id} className="admin-card admin-category-card">
        <div className="admin-category-card-main">
          <div>
            <h3>{cat.name}</h3>
            <p className="muted small">/{cat.slug}</p>
          </div>
          <div className="admin-card-actions">
            <IconButton
              icon="folderPlus"
              label={`Nueva subcategoría de ${cat.name}`}
              onClick={() => startSubcategory(cat)}
            />
            <IconButton icon="edit" label={`Editar ${cat.name}`} onClick={() => startEdit(cat)} />
            <IconButton
              icon="trash"
              variant="danger"
              label={`Eliminar ${cat.name}`}
              onClick={() => handleDelete(cat.id)}
            />
          </div>
        </div>

        {children.length > 0 && (
          <details
            className="admin-category-sublist"
            open={openParentIds.has(cat.id)}
            onToggle={(e) => setParentListOpen(cat.id, e.currentTarget.open)}
          >
            <summary>{subLabel}</summary>
            <ul className="admin-category-sublist-items">
              {children.map((child) => (
                <li key={child.id} className="admin-category-subitem">
                  <div className="admin-category-subitem-info">
                    <span className="admin-category-subitem-name">{child.name}</span>
                    <span className="muted small">/{child.slug}</span>
                  </div>
                  <div className="admin-card-actions">
                    <IconButton
                      icon="edit"
                      label={`Editar ${child.name}`}
                      onClick={() => startEdit(child)}
                    />
                    <IconButton
                      icon="trash"
                      variant="danger"
                      label={`Eliminar ${child.name}`}
                      onClick={() => handleDelete(child.id)}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
      </article>
    )
  }

  const parentOptions = roots.filter((r) => r.id !== editingId)
  const isSubcategoryForm = Boolean(parentLabel)
  const formTitle = editingId
    ? 'Editar categoría'
    : isSubcategoryForm
      ? `Nueva subcategoría de «${parentLabel}»`
      : parentId
        ? 'Nueva subcategoría'
        : 'Nueva categoría principal'

  return (
    <div>
      <div className="section-header">
        <h1>Categorías</h1>
        <IconButton
          icon={showForm && !editingId ? 'cancel' : 'plus'}
          variant={showForm && !editingId ? 'ghost' : 'primary'}
          label={showForm && !editingId ? 'Cancelar' : 'Nueva categoría principal'}
          onClick={() => {
            if (showForm && !editingId) resetForm()
            else startCreatePrincipal()
          }}
        />
      </div>

      <p className="muted small">
        Usa el botón + para una categoría de primer nivel. Para subcategorías, pulsa el icono de
        carpeta en la categoría padre. Las subcategorías se muestran en una lista desplegable para
        no saturar la pantalla.
      </p>

      {showForm && (
        <form className="form admin-form" onSubmit={handleSubmit} noValidate>
          <h2>{formTitle}</h2>
          <label>
            Nombre *
            <input
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Pijamas"
            />
          </label>

          {!isSubcategoryForm && (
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
              <span className="muted small">
                Déjalo sin marcar para categoría principal; elige una para crear subcategoría.
              </span>
            </label>
          )}

          {formError && <p className="error-text">{formError}</p>}

          <div className="form-actions">
            <IconButton
              type="submit"
              icon={editingId ? 'save' : 'plus'}
              variant="primary"
              label={submitting ? 'Guardando…' : editingId ? 'Actualizar categoría' : 'Crear categoría'}
              busy={submitting}
              disabled={submitting}
            />
            <IconButton icon="cancel" label="Cancelar" onClick={resetForm} />
          </div>
        </form>
      )}

      {loading && <p className="muted">Cargando…</p>}

      <div className="admin-cards">
        {roots.map((cat) => renderRootCategory(cat))}
      </div>
    </div>
  )
}
