import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { SizeVariantEditor } from '@/components/SizeVariantEditor'
import { formatPrice } from '@/lib/format'
import {
  createProduct,
  deleteProduct,
  fetchAdminProducts,
  fetchCategories,
  updateProduct,
  uploadProductImage,
  variantsFromProduct,
  type VariantInput,
} from '@/lib/admin'
import { fetchSuppliers } from '@/lib/suppliers'
import { DISPATCH_OPTIONS, dispatchModeLabel } from '@/lib/dispatch'
import {
  buildDefaultVariants,
  formatSizeScheme,
  SIZE_SCHEME_OPTIONS,
  type SizeScheme,
} from '@/lib/sizes'
import type { Category, DispatchMode, Supplier } from '@/types/database'
import { getAvailableStock, getPrimaryImage } from '@/lib/products'
import type { Product } from '@/types/database'

const emptyProduct = {
  name: '',
  description: '',
  price: '',
  stock: '0',
  categoryId: '',
  isActive: true,
  sizeScheme: 'none' as SizeScheme,
  dispatchMode: 'store' as DispatchMode,
  supplierId: '',
}

export function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyProduct)
  const [variantRows, setVariantRows] = useState<VariantInput[]>([])
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [filterCategory, setFilterCategory] = useState('')

  const usesSizes = form.sizeScheme !== 'none'
  const usesSupplier = form.dispatchMode === 'supplier'
  const activeSuppliers = suppliers.filter((s) => s.is_active)

  function defaultCategoryId(cats: Category[]) {
    return cats[0]?.id ?? ''
  }

  async function load() {
    setLoading(true)
    setLoadError(null)

    try {
      const cats = await fetchCategories()
      setCategories(cats)
      setForm((f) => ({
        ...f,
        categoryId: f.categoryId || defaultCategoryId(cats),
      }))
    } catch {
      setCategories([])
      setLoadError('No se pudieron cargar las categorías.')
    }

    try {
      setSuppliers(await fetchSuppliers())
    } catch {
      setSuppliers([])
    }

    try {
      setProducts(await fetchAdminProducts())
    } catch {
      setLoadError((prev) => prev ?? 'No se pudieron cargar los productos.')
      setProducts([])
    }

    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [])

  function resetForm() {
    setEditingId(null)
    setForm({
      ...emptyProduct,
      categoryId: defaultCategoryId(categories),
      supplierId: activeSuppliers[0]?.id ?? '',
    })
    setVariantRows([])
    setImageFile(null)
    setShowForm(false)
  }

  function startEdit(p: Product) {
    setEditingId(p.id)
    const scheme = (p.size_scheme ?? 'none') as SizeScheme
    setForm({
      name: p.name,
      description: p.description ?? '',
      price: String(p.price),
      stock: String(p.stock),
      categoryId: p.category_id ?? '',
      isActive: p.is_active,
      sizeScheme: scheme,
      dispatchMode: (p.dispatch_mode ?? 'store') as DispatchMode,
      supplierId: p.supplier_id ?? '',
    })
    setVariantRows(scheme === 'none' ? [] : variantsFromProduct(p))
    setImageFile(null)
    setShowForm(true)
  }

  function handleSchemeChange(scheme: SizeScheme) {
    setForm((f) => ({ ...f, sizeScheme: scheme }))
    setVariantRows(scheme === 'none' ? [] : buildDefaultVariants(scheme))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()

    if (!form.categoryId) {
      alert('Selecciona una categoría.')
      return
    }
    if (usesSupplier && !form.supplierId) {
      alert('Selecciona un proveedor.')
      return
    }
    if (usesSizes && !variantRows.some((v) => v.enabled && v.stock > 0)) {
      alert('Activa al menos una talla con stock mayor a 0.')
      return
    }

    setSubmitting(true)
    try {
      const input = {
        name: form.name,
        description: form.description,
        price: Number(form.price),
        stock: usesSizes ? 0 : Number(form.stock),
        categoryId: form.categoryId,
        isActive: form.isActive,
        sizeScheme: form.sizeScheme,
        dispatchMode: form.dispatchMode,
        supplierId: usesSupplier ? form.supplierId : null,
        variants: usesSizes ? variantRows : undefined,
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
      alert('Error al guardar. Ejecuta supabase/schema.sql (ver supabase/README.md).')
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
          disabled={loading || categories.length === 0}
        >
          {showForm && !editingId ? 'Cancelar' : '+ Nuevo producto'}
        </button>
      </div>

      {loadError && <p className="error-text">{loadError}</p>}

      {!loading && categories.length === 0 && !loadError && (
        <p className="error-text">
          Primero crea al menos una categoría en{' '}
          <Link to="/admin/categorias">Categorías</Link>.
        </p>
      )}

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

      {showForm && categories.length > 0 && (
        <form className="form admin-form admin-form-wide" onSubmit={handleSubmit}>
          <h2>{editingId ? 'Editar producto' : 'Nuevo producto'}</h2>

          <label>
            Categoría *
            <select
              required
              value={form.categoryId || defaultCategoryId(categories)}
              onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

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
            {!usesSizes && (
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
            )}
          </div>

          <fieldset className="dispatch-fieldset">
            <legend>Despacho</legend>
            {DISPATCH_OPTIONS.map((opt) => (
              <label key={opt.value} className="radio-card">
                <input
                  type="radio"
                  name="dispatchMode"
                  value={opt.value}
                  checked={form.dispatchMode === opt.value}
                  onChange={() =>
                    setForm((f) => ({
                      ...f,
                      dispatchMode: opt.value,
                      supplierId:
                        opt.value === 'supplier'
                          ? f.supplierId || activeSuppliers[0]?.id || ''
                          : '',
                    }))
                  }
                />
                <span>
                  <strong>{opt.label}</strong>
                  <span className="muted small block">{opt.hint}</span>
                </span>
              </label>
            ))}

            {usesSupplier && (
              <label>
                Proveedor *
                {activeSuppliers.length === 0 ? (
                  <p className="error-text small">
                    No hay proveedores.{' '}
                    <Link to="/admin/proveedores">Crear proveedor</Link>
                  </p>
                ) : (
                  <select
                    required
                    value={form.supplierId}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, supplierId: e.target.value }))
                    }
                  >
                    <option value="" disabled>
                      Selecciona proveedor
                    </option>
                    {activeSuppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — {s.city}
                      </option>
                    ))}
                  </select>
                )}
              </label>
            )}
          </fieldset>

          <label>
            Tipo de tallas
            <select
              value={form.sizeScheme}
              onChange={(e) => handleSchemeChange(e.target.value as SizeScheme)}
            >
              {SIZE_SCHEME_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {usesSizes && (
            <SizeVariantEditor
              scheme={form.sizeScheme}
              variants={variantRows}
              onChange={setVariantRows}
            />
          )}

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
          const stock = getAvailableStock(p)
          return (
            <article key={p.id} className="admin-card admin-card-row">
              {img ? (
                <img src={img} alt="" className="admin-card-thumb" />
              ) : (
                <div className="admin-card-thumb placeholder" />
              )}
              <div className="admin-card-body">
                <h3>{p.name}</h3>
                <p className="muted small">
                  {p.categories?.name ?? '—'} · {formatPrice(p.price)} · Stock {stock}
                  {p.size_scheme && p.size_scheme !== 'none'
                    ? ` · ${formatSizeScheme(p.size_scheme)}`
                    : ''}{' '}
                  · {dispatchModeLabel(p.dispatch_mode ?? 'store')}
                  {p.suppliers
                    ? ` · ${p.suppliers.name} (${p.suppliers.city})`
                    : p.origin_city
                      ? ` · ${p.origin_city}`
                      : ''}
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
