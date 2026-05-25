import { useEffect, useState, type FormEvent } from 'react'
import { formatPrice } from '@/lib/format'
import {
  createProduct,
  deleteProduct,
  fetchAdminProducts,
  fetchCategories,
  updateProduct,
  uploadProductImage,
} from '@/lib/admin'
import { getPrimaryImage } from '@/lib/products'
import type { Product } from '@/types/database'

const emptyProduct = {
  name: '',
  description: '',
  price: '',
  stock: '0',
  categoryId: '',
  isActive: true,
}

export function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyProduct)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [filterCategory, setFilterCategory] = useState('')

  function load() {
    Promise.all([fetchAdminProducts(), fetchCategories()])
      .then(([prods, cats]) => {
        setProducts(prods)
        setCategories(cats)
        if (cats[0] && !form.categoryId) setForm((f) => ({ ...f, categoryId: cats[0].id }))
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function resetForm() {
    setEditingId(null)
    setForm({ ...emptyProduct, categoryId: categories[0]?.id ?? '' })
    setImageFile(null)
    setShowForm(false)
  }

  function startEdit(p: Product) {
    setEditingId(p.id)
    setForm({
      name: p.name,
      description: p.description ?? '',
      price: String(p.price),
      stock: String(p.stock),
      categoryId: p.category_id ?? '',
      isActive: p.is_active,
    })
    setImageFile(null)
    setShowForm(true)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    try {
      const input = {
        name: form.name,
        description: form.description,
        price: Number(form.price),
        stock: Number(form.stock),
        categoryId: form.categoryId || null,
        isActive: form.isActive,
      }

      if (editingId) {
        await updateProduct(editingId, input)
        if (imageFile) await uploadProductImage(editingId, imageFile)
      } else {
        const product = await createProduct(input)
        if (imageFile) await uploadProductImage(product.id, imageFile)
      }
      resetForm()
      load()
    } catch {
      alert('Error al guardar producto.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar este producto?')) return
    try {
      await deleteProduct(id)
      setProducts((p) => p.filter((x) => x.id !== id))
    } catch {
      alert('No se pudo eliminar.')
    }
  }

  const filtered = filterCategory
    ? products.filter((p) => p.category_id === filterCategory)
    : products

  return (
    <div>
      <div className="section-header">
        <h1>Productos</h1>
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
          {showForm && !editingId ? 'Cancelar' : '+ Nuevo producto'}
        </button>
      </div>

      {categories.length > 0 && (
        <div className="admin-toolbar">
          <label>
            Filtrar categoría
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
            >
              <option value="">Todas</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {showForm && (
        <form className="form admin-form admin-form-wide" onSubmit={handleSubmit}>
          <h2>{editingId ? 'Editar producto' : 'Nuevo producto'}</h2>
          <label>
            Nombre *
            <input
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </label>
          <label>
            Descripción
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </label>
          <div className="form-row">
            <label>
              Precio (COP) *
              <input
                type="number"
                required
                min={0}
                value={form.price}
                onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
              />
            </label>
            <label>
              Stock *
              <input
                type="number"
                required
                min={0}
                value={form.stock}
                onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
              />
            </label>
          </div>
          <label>
            Categoría
            <select
              value={form.categoryId}
              onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}
            >
              <option value="">Sin categoría</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
            />
            Visible en catálogo (activo)
          </label>
          <label>
            {editingId ? 'Nueva imagen (opcional)' : 'Imagen'}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Guardando…' : editingId ? 'Actualizar' : 'Crear producto'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={resetForm}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {loading && <p className="muted">Cargando…</p>}

      <div className="admin-product-list">
        {filtered.map((p) => {
          const img = getPrimaryImage(p)
          return (
            <article key={p.id} className="admin-card admin-card-row">
              {img ? <img src={img} alt="" className="admin-card-thumb" /> : <div className="admin-card-thumb placeholder" />}
              <div className="admin-card-body">
                <h3>{p.name}</h3>
                <p className="muted small">
                  {p.categories?.name ?? 'Sin categoría'} · {formatPrice(p.price)} · Stock {p.stock}
                </p>
                {!p.is_active && <span className="tag tag-muted">Oculto</span>}
              </div>
              <div className="admin-card-actions">
                <button type="button" className="btn btn-ghost" onClick={() => startEdit(p)}>
                  Editar
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => handleDelete(p.id)}>
                  Eliminar
                </button>
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
